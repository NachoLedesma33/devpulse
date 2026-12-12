// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createDb, type Db } from "@/lib/db/client";
import { listModelLifecycle, listModelOptions } from "@/lib/db/repositories";
import { changes, entities, models, snapshots, type ChangeType } from "@/lib/db/schema";
import { seedCatalog } from "@/lib/db/seed";

const dir = mkdtempSync(join(tmpdir(), "devpulse-lifecycle-"));
const url = `file:${join(dir, "test.db")}`;
const T0 = new Date("2026-12-10T00:00:00.000Z");

describe("listModelLifecycle", () => {
  let db: Db;
  let client: ReturnType<typeof createDb>["client"];

  async function insertModel(
    suffix: string,
    options: {
      capabilities?: Record<string, unknown>;
      changeType?: ChangeType;
      detectedAt?: Date;
      availability?: string;
    } = {},
  ) {
    const entityId = `ent-${suffix}`;
    const modelId = `model-${suffix}`;
    await db.insert(entities).values({
      id: entityId,
      platformId: "opencode-go",
      sourceId: "opencode-go-models",
      entityType: "model",
      externalKey: `vendor/modelo-${suffix}`,
      canonicalUrl: `https://opencode.ai/docs/go`,
      firstSeenAt: T0,
      lastSeenAt: T0,
    });
    await db.insert(models).values({
      id: modelId,
      entityId,
      name: `Modelo ${suffix}`,
      provider: "vendor",
      inputPrice: "0.150000",
      outputPrice: "0.600000",
      currency: "USD",
      contextWindow: 131_072,
      capabilities: options.capabilities ?? {},
      freeState: "paid",
      availability: options.availability ?? "available",
      firstSeenAt: T0,
      lastUpdatedAt: T0,
    });
    await db.insert(snapshots).values({
      id: `snap-${suffix}`,
      entityId,
      capturedAt: T0,
      contentHash: `hash-${suffix}`,
      payload: { title: `Modelo ${suffix}`, fields: {} },
      sourceUrl: "https://opencode.ai/docs/go",
      httpStatus: 200,
    });
    if (options.changeType) {
      await db.insert(changes).values({
        id: `change-${suffix}`,
        entityId,
        snapshotId: `snap-${suffix}`,
        changeType: options.changeType,
        severity: "medium",
        detectedAt: options.detectedAt ?? T0,
        dedupeKey: `dedupe-${suffix}`,
      });
    }
    return modelId;
  }

  beforeAll(async () => {
    const created = createDb(url);
    db = created.db;
    client = created.client;
    await migrate(db, { migrationsFolder: "./drizzle" });
    await seedCatalog(db);

    await insertModel("nuevo", {
      changeType: "CREATED",
      detectedAt: new Date("2026-12-12T01:00:00.000Z"),
    });
    await insertModel("retirado", {
      changeType: "REMOVED",
      detectedAt: new Date("2026-12-12T02:00:00.000Z"),
      availability: "retired",
    });
    await insertModel("relanzado", {
      changeType: "RESTORED",
      detectedAt: new Date("2026-12-12T03:00:00.000Z"),
    });
    await insertModel("deprecado", {
      capabilities: { deprecated: true, catalog: "opencode-zen" },
    });
    await insertModel("posible", {
      capabilities: { retirement: { status: "possible", missedRuns: 1 } },
    });
  });

  afterAll(() => {
    client.close();
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // En Windows el handle de libSQL puede seguir tomado; el SO limpia el temp.
    }
  });

  it("separa nuevos, retirados, relanzados, deprecados y posible retiro", async () => {
    const lifecycle = await listModelLifecycle(db, { limitPerSection: 10 });

    expect(lifecycle.added.map(({ model }) => model.name)).toEqual(["Modelo nuevo"]);
    expect(lifecycle.added[0]?.detectedAt?.toISOString()).toBe("2026-12-12T01:00:00.000Z");

    expect(lifecycle.removed.map(({ model }) => model.name)).toEqual(["Modelo retirado"]);
    expect(lifecycle.removed[0]?.detectedAt?.toISOString()).toBe("2026-12-12T02:00:00.000Z");

    expect(lifecycle.restored.map(({ model }) => model.name)).toEqual(["Modelo relanzado"]);

    expect(lifecycle.deprecated.map(({ model }) => model.name)).toEqual(["Modelo deprecado"]);
    expect(lifecycle.deprecated[0]?.detectedAt).toBeNull();

    expect(lifecycle.possibleRetirement.map(({ model }) => model.name)).toEqual(["Modelo posible"]);
  });

  it("el comparador incluye modelos OpenCode proyectados", async () => {
    const options = await listModelOptions(db);
    expect(options.map(({ name }) => name)).toContain("Modelo nuevo");
    expect(options.map(({ name }) => name)).toContain("Modelo deprecado");
  });
});
