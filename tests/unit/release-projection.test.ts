// @vitest-environment node
import { eq } from "drizzle-orm";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createDb, type Db } from "@/lib/db/client";
import { entities, releases, snapshots } from "@/lib/db/schema";
import { seedCatalog } from "@/lib/db/seed";
import { listReleasesWithPlatform } from "@/lib/db/repositories";
import { projectReleases, projectionFromSnapshot } from "@/lib/releases/projection";

const at = (iso: string) => new Date(iso);

describe("proyección de releases (F6-01)", () => {
  it("mapea versión, canal, fecha, link a notas y highlights sin inventar", () => {
    const full = projectionFromSnapshot({
      externalKey: "2.4.6",
      canonicalUrl: "https://github.com/sst/opencode/releases/tag/v2.4.6",
      summary: "Corrige la sesión",
      publishedAt: at("2026-12-01T12:00:00.000Z").getTime(),
      fields: { version: "2.4.6", channel: "desktop" },
    });
    expect(full.version).toBe("2.4.6");
    expect(full.channel).toBe("desktop");
    expect(full.publishedAt?.toISOString()).toBe("2026-12-01T12:00:00.000Z");
    expect(full.notesUrl).toContain("/releases/tag/v2.4.6");
    expect(full.highlights).toEqual({ summary: "Corrige la sesión" });

    const bare = projectionFromSnapshot({ externalKey: "0.1.0", fields: {} });
    expect(bare.version).toBe("0.1.0");
    expect(bare.channel).toBe("cli");
    expect(bare.publishedAt).toBeNull();
    expect(bare.notesUrl).toBeNull();
    expect(bare.highlights).toBeNull();

    const invalid = projectionFromSnapshot({ fields: { channel: "wat" } });
    expect(invalid.version).toBe("sin versión");
    expect(invalid.channel).toBe("cli");
  });
});

describe("projectReleases (F6-01)", () => {
  const dir = mkdtempSync(join(tmpdir(), "devpulse-releases-"));
  const url = `file:${join(dir, "test.db")}`;
  const T0 = at("2026-12-01T00:00:00.000Z");
  let db: Db;
  let client: ReturnType<typeof createDb>["client"];

  beforeAll(async () => {
    const created = createDb(url);
    db = created.db;
    client = created.client;
    await migrate(db, { migrationsFolder: "./drizzle" });
    await seedCatalog(db);

    await db.insert(entities).values({
      id: "ent-release",
      platformId: "opencode",
      sourceId: "opencode-releases",
      entityType: "release",
      externalKey: "2.4.6",
      canonicalUrl: "https://github.com/sst/opencode/releases/tag/v2.4.6",
      firstSeenAt: T0,
      lastSeenAt: T0,
    });
    await db.insert(snapshots).values({
      id: "snap-release",
      entityId: "ent-release",
      capturedAt: T0,
      contentHash: "hash-release",
      payload: {
        entityType: "release",
        externalKey: "2.4.6",
        canonicalUrl: "https://github.com/sst/opencode/releases/tag/v2.4.6",
        title: "v2.4.6",
        summary: "Corrige la sesión",
        publishedAt: T0.getTime(),
        fields: { version: "2.4.6", channel: "desktop" },
        contentHash: "hash-release",
      },
      sourceUrl: "https://github.com/sst/opencode/releases/tag/v2.4.6",
      httpStatus: 200,
    });
  });

  afterAll(() => {
    client.close();
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // Windows puede retener el handle de libSQL; el SO limpia el temp.
    }
  });

  it("proyecta una fila y reprojectar no duplica", async () => {
    expect(await projectReleases(db)).toEqual({ projected: 1 });
    expect(await projectReleases(db)).toEqual({ projected: 1 });

    const rows = await db.select().from(releases);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      entityId: "ent-release",
      version: "2.4.6",
      channel: "desktop",
    });
    expect(rows[0]?.notesUrl).toContain("/releases/tag/v2.4.6");

    const [entity] = await db.select().from(entities).where(eq(entities.id, "ent-release"));
    expect(entity?.entityType).toBe("release");
  });

  it("busca por versión y por texto de notas sin distinguir mayúsculas (F6-04)", async () => {
    await projectReleases(db);

    expect(await listReleasesWithPlatform(db, { query: "2.4" })).toHaveLength(1);
    expect(await listReleasesWithPlatform(db, { query: "CORRIGE" })).toHaveLength(1);
    expect(await listReleasesWithPlatform(db, { query: "  sesión " })).toHaveLength(1);
    expect(await listReleasesWithPlatform(db, { query: "no-existe" })).toHaveLength(0);
    expect(await listReleasesWithPlatform(db)).toHaveLength(1);
  });
});
