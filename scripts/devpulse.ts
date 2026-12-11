import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { tryLock, releaseLock } from "./lock";

import { createClient } from "@libsql/client";
import { config as loadEnv } from "dotenv";
import { count, desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";

import { detectAndPersistChanges } from "@/lib/changes/flow";
import { GithubReleaseAdapter } from "@/lib/collectors/adapters/github-release";
import { HtmlAdapter, type HtmlSelectors } from "@/lib/collectors/adapters/html";
import { ModelCatalogAdapter } from "@/lib/collectors/adapters/model-catalog";
import { RssAdapter } from "@/lib/collectors/adapters/rss";
import { runCollection } from "@/lib/collectors/collect";
import { fetchUrl } from "@/lib/collectors/http";
import type { FetchContext, SourceAdapter } from "@/lib/collectors/types";
import * as schema from "@/lib/db/schema";
import { seedCatalog } from "@/lib/db/seed";
import { getRetentionDays } from "@/lib/db/settings";
import { projectModels } from "@/lib/models/projection";
import { detectRetirements } from "@/lib/models/retirement";
import { projectReleases } from "@/lib/releases/projection";
import { reconcileSources } from "@/lib/reconciliation/stale";
import { runRetention } from "@/lib/retention/cleanup";

/**
 * Herramientas de operación del gate F2 (no forman parte del runtime de Next):
 *   npm run collect -- [--source <id>]
 *   npm run db:inspect -- [--snapshots N]
 *
 * Se ejecutan con `tsx` (respeta el alias `@/*` de tsconfig). No importan
 * `@/lib/db/client` en runtime porque ese módulo trae `server-only`.
 */

type SourceRow = typeof schema.sources.$inferSelect;
type Db = Awaited<ReturnType<typeof openDb>>["db"];

const USER_AGENT = "DevPulse/1.0 (+https://github.com/NachoLedesma33/devpulse)";

function argValue(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function openDb() {
  loadEnv({ path: ".env.local" });
  const url = process.env.TURSO_DATABASE_URL ?? "file:./.tmp/dev.db";
  if (url.startsWith("file:")) {
    mkdirSync(dirname(url.slice("file:".length)), { recursive: true });
  }
  const authToken = process.env.TURSO_AUTH_TOKEN;
  const client = createClient(authToken ? { url, authToken } : { url });
  const db = drizzle({ client, schema });
  await migrate(db, { migrationsFolder: "./drizzle" });
  await seedCatalog(db);
  return { db, url };
}

function configRecord(source: SourceRow): Record<string, unknown> {
  return source.config ?? {};
}

function allowlistFor(source: SourceRow): string[] {
  const configured = configRecord(source).allowlist;
  if (Array.isArray(configured) && configured.length > 0) {
    return configured.map(String);
  }
  return [new URL(source.url).hostname];
}

function adapterFor(source: SourceRow): SourceAdapter {
  const config = configRecord(source);
  const entityType = typeof config.entityType === "string" ? config.entityType : undefined;
  switch (source.kind) {
    case "github_release":
      return new GithubReleaseAdapter({ id: source.id, kind: "github_release", url: source.url });
    case "rss":
      return new RssAdapter({
        id: source.id,
        kind: "rss",
        url: source.url,
        ...(entityType ? { entityType } : {}),
      });
    case "html":
      return new HtmlAdapter({
        id: source.id,
        kind: "html",
        url: source.url,
        selectors: config.selectors as HtmlSelectors,
        ...(entityType ? { entityType } : {}),
      });
    case "model_catalog":
      return new ModelCatalogAdapter({
        id: source.id,
        kind: "model_catalog",
        url: source.url,
        ...(entityType ? { entityType } : {}),
      });
    default:
      throw new Error(`Sin adaptador para kind "${source.kind}" (${source.id})`);
  }
}

function contextFor(source: SourceRow): FetchContext {
  const allowlist = allowlistFor(source);
  return {
    allowlist,
    timeoutMs: 10_000,
    maxBytes: 2 * 1024 * 1024,
    userAgent: USER_AGENT,
    now: new Date(),
    fetch: (url) => fetchUrl(url, { allowlist, userAgent: USER_AGENT }),
  };
}

async function collect(db: Db): Promise<number> {
  const only = argValue("--source");
  const rows = await db.select().from(schema.sources).where(eq(schema.sources.enabled, true));
  const enabled = only ? rows.filter((s) => s.id === only) : rows;
  if (enabled.length === 0) {
    console.log("No hay fuentes habilitadas para recolectar.");
    return 0;
  }

  let errors = 0;
  const now = Date.now();
  const slotKey = new Date(Math.floor(now / 1_800_000) * 1_800_000).toISOString();
  // F8-02: adquisición de lock (evita corridas simultáneas)
  const lockAcquired = tryLock(slotKey);
  if (!lockAcquired) {
    console.log("Slot bloqueado: otra corrida en progreso");
    return errors;
  }

  for (const source of enabled) {
    const result = await runCollection({
      db,
      source: { id: source.id, platformId: source.platformId, kind: source.kind },
      adapter: adapterFor(source),
      ctx: contextFor(source),
      job: `collect:${source.id}`,
      slotKey,
      now,
    });
    const flag = result.status === "error" ? `ERROR [${result.errorCode}]` : result.status;
    if (result.status === "error") errors += 1;
    console.log(
      `${source.id.padEnd(20)} ${flag.padEnd(12)} items=${result.itemsFetched} snaps=${result.snapshotsInserted} skipped=${result.skipped}`,
    );

    if (source.kind === "model_catalog") {
      const entityType =
        typeof configRecord(source).entityType === "string"
          ? String(configRecord(source).entityType)
          : "model";
      const { projected } = await projectModels(db, { platformId: source.platformId, entityType });
      console.log(`  ${source.id}: models proyectados=${projected}`);
      const retirement = await detectRetirements(db, { platformId: source.platformId, entityType });
      console.log(
        `  ${source.id}: retirados=${retirement.retired} posibles=${retirement.possible} cambios=${retirement.changesInserted}`,
      );
    }
  }

  const releaseProjection = await projectReleases(db);
  console.log(`releases proyectados=${releaseProjection.projected}`);

  console.log(`\nslot=${slotKey} fuentes=${enabled.length} errores=${errors}`);
  // F8-02: liberar lock
  releaseLock(slotKey);
  return errors;
}

async function inspect(db: Db): Promise<void> {
  const limit = Number(argValue("--snapshots") ?? 5);
  const [p] = await db.select({ n: count() }).from(schema.platforms);
  const [s] = await db.select({ n: count() }).from(schema.sources);
  const [e] = await db.select({ n: count() }).from(schema.entities);
  const [sn] = await db.select({ n: count() }).from(schema.snapshots);
  const [r] = await db.select({ n: count() }).from(schema.runs);
  const [ch] = await db.select({ n: count() }).from(schema.changes);
  const [m] = await db.select({ n: count() }).from(schema.models);
  const counts = {
    platforms: p?.n ?? 0,
    sources: s?.n ?? 0,
    entities: e?.n ?? 0,
    snapshots: sn?.n ?? 0,
    runs: r?.n ?? 0,
    changes: ch?.n ?? 0,
    models: m?.n ?? 0,
  };
  console.log("Conteos:", counts);

  const recent = await db
    .select()
    .from(schema.snapshots)
    .orderBy(desc(schema.snapshots.capturedAt))
    .limit(Number.isFinite(limit) ? limit : 5);
  console.log(`\nÚltimos ${recent.length} snapshots:`);
  for (const snap of recent) {
    console.log(
      `  ${snap.entityId.slice(0, 8)}  ${snap.contentHash.slice(0, 12)}  ${snap.capturedAt.toISOString()}  ${snap.sourceUrl ?? ""}`,
    );
  }
}

async function detect(db: Db): Promise<void> {
  const entities = await db.select({ id: schema.entities.id }).from(schema.entities);
  let inserted = 0;
  let skipped = 0;
  for (const entity of entities) {
    const result = await detectAndPersistChanges({ db, entityId: entity.id });
    inserted += result.inserted;
    skipped += result.skipped;
  }
  console.log(`entidades=${entities.length} cambios_nuevos=${inserted} sin_cambio=${skipped}`);
}

async function retention(db: Db): Promise<void> {
  const days = await getRetentionDays(db);
  const result = await runRetention(db, { days });
  console.log(
    `retención días=${days} corte=${result.cutoff.toISOString()} cambios=${result.deletedChanges} snapshots=${result.deletedSnapshots} corridas=${result.deletedRuns}`,
  );
}

async function reconcile(db: Db): Promise<number> {
  const result = await reconcileSources(db);
  for (const stale of result.stale) {
    console.log(
      `STALE ${stale.sourceId} reason=${stale.reason} lastSuccessAt=${stale.lastSuccessAt?.toISOString() ?? "sin registro"} ageMs=${stale.ageMs ?? "-"} thresholdMs=${stale.thresholdMs} lastStatus=${stale.lastStatus ?? "-"}`,
    );
  }
  console.log(
    `reconciliación checkedAt=${result.checkedAt.toISOString()} habilitadas=${result.totalEnabled} vencidas=${result.stale.length}`,
  );
  return result.stale.length;
}

async function main(): Promise<void> {
  const command = process.argv[2];
  const { db } = await openDb();
  if (command === "collect") {
    process.exitCode = (await collect(db)) > 0 ? 1 : 0;
  } else if (command === "detect") {
    await detect(db);
  } else if (command === "inspect") {
    await inspect(db);
  } else if (command === "retention") {
    await retention(db);
  } else if (command === "reconcile") {
    process.exitCode = (await reconcile(db)) > 0 ? 1 : 0;
  } else {
    console.error("Uso: devpulse.ts <collect|detect|inspect|retention|reconcile> [flags]");
    process.exitCode = 1;
  }
}

void main();
