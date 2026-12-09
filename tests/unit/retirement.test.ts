// @vitest-environment node
import { eq } from "drizzle-orm";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createDb, type Db } from "@/lib/db/client";
import { changes, entities, models, runs, snapshots } from "@/lib/db/schema";
import { seedCatalog } from "@/lib/db/seed";
import {
  countMissedRuns,
  detectRetirements,
  retirementLabel,
  retirementNote,
  retirementStatus,
  retirementStatusFromCapabilities,
} from "@/lib/models/retirement";

const at = (iso: string) => new Date(iso);

describe("regla de retiro (F5-06)", () => {
  const lastSeen = at("2026-12-01T00:00:00.000Z");

  it("cuenta solo corridas exitosas posteriores al ultimo avistamiento", () => {
    const finished = [
      at("2026-11-01T00:00:00.000Z"),
      at("2026-12-02T00:00:00.000Z"),
      at("2026-12-03T00:00:00.000Z"),
    ];
    expect(countMissedRuns(lastSeen, finished)).toBe(2);
    expect(countMissedRuns(lastSeen, [])).toBe(0);
  });

  it("una sola ausencia es posible retiro; dos afirman el retiro", () => {
    expect(retirementStatus(0)).toBe("active");
    expect(retirementStatus(1)).toBe("possible");
    expect(retirementStatus(2)).toBe("retired");
    expect(retirementStatus(5)).toBe("retired");
    expect(retirementLabel("possible")).toBe("Posible retiro");
    expect(retirementNote("possible", 1)).toContain("No se afirma");
    expect(retirementNote("active", 0)).toBe("");
  });

  it("lee el estado de capabilities sin inventar valores", () => {
    expect(retirementStatusFromCapabilities({ retirement: { status: "possible" } })).toBe(
      "possible",
    );
    expect(retirementStatusFromCapabilities({ retirement: { status: "retired" } })).toBe("retired");
    expect(retirementStatusFromCapabilities({})).toBeNull();
    expect(retirementStatusFromCapabilities(null)).toBeNull();
    expect(retirementStatusFromCapabilities({ retirement: { status: "otro" } })).toBeNull();
  });
});

describe("detectRetirements (F5-06)", () => {
  const dir = mkdtempSync(join(tmpdir(), "devpulse-retirement-"));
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
      id: "ent-retiro",
      platformId: "openrouter",
      sourceId: "openrouter-models",
      entityType: "model",
      externalKey: "vendor/modelo-retirado",
      canonicalUrl: "https://openrouter.ai/vendor/modelo-retirado",
      firstSeenAt: T0,
      lastSeenAt: T0,
    });
    await db.insert(models).values({
      id: "model-retiro",
      entityId: "ent-retiro",
      name: "Modelo retirado",
      provider: "vendor",
      inputPrice: "1.000000",
      outputPrice: "2.000000",
      currency: "USD",
      contextWindow: 8192,
      freeState: "paid",
      availability: "available",
      firstSeenAt: T0,
      lastUpdatedAt: T0,
    });
    await db.insert(snapshots).values({
      id: "snap-retiro",
      entityId: "ent-retiro",
      capturedAt: T0,
      contentHash: "hash-retiro",
      payload: { title: "Modelo retirado", fields: { inputPrice: "1.000000" } },
      sourceUrl: "https://openrouter.ai/vendor/modelo-retirado",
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

  it("con una corrida posterior no afirma retiro ni inserta cambios", async () => {
    await db.insert(runs).values({
      id: "run-1",
      job: "collect:openrouter-models",
      slotKey: "2026-12-02T00:00:00.000Z",
      startedAt: at("2026-12-02T00:00:00.000Z"),
      finishedAt: at("2026-12-02T00:01:00.000Z"),
      status: "success",
      itemsFetched: 1,
    });

    const report = await detectRetirements(db, {
      platformId: "openrouter",
      now: at("2026-12-02T00:05:00.000Z"),
    });
    expect(report).toMatchObject({ retired: 0, possible: 1, changesInserted: 0 });

    const [model] = await db.select().from(models).where(eq(models.id, "model-retiro"));
    expect(model?.availability).toBe("available");
    expect(model?.capabilities).toMatchObject({
      retirement: { status: "possible", missedRuns: 1 },
    });
    const rows = await db.select().from(changes);
    expect(rows).toHaveLength(0);
  });

  it("con dos corridas seguidas marca retirado e inserta REMOVED una sola vez", async () => {
    await db.insert(runs).values({
      id: "run-2",
      job: "collect:openrouter-models",
      slotKey: "2026-12-03T00:00:00.000Z",
      startedAt: at("2026-12-03T00:00:00.000Z"),
      finishedAt: at("2026-12-03T00:01:00.000Z"),
      status: "success",
      itemsFetched: 1,
    });

    const first = await detectRetirements(db, {
      platformId: "openrouter",
      now: at("2026-12-03T00:05:00.000Z"),
    });
    expect(first).toMatchObject({ retired: 1, possible: 0, changesInserted: 1 });

    const [change] = await db.select().from(changes);
    expect(change?.changeType).toBe("REMOVED");
    expect(change?.snapshotId).toBe("snap-retiro");
    expect(change?.evidenceUrl).toBe("https://openrouter.ai/vendor/modelo-retirado");

    const [model] = await db.select().from(models).where(eq(models.id, "model-retiro"));
    expect(model?.availability).toBe("retired");
    expect(model?.capabilities).toMatchObject({ retirement: { status: "retired", missedRuns: 2 } });

    const second = await detectRetirements(db, {
      platformId: "openrouter",
      now: at("2026-12-03T01:00:00.000Z"),
    });
    expect(second).toMatchObject({ retired: 1, changesInserted: 0 });
    const all = await db.select().from(changes);
    expect(all).toHaveLength(1);
  });
});
