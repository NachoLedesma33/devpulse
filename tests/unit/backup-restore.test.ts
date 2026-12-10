// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, describe, expect, it } from "vitest";

import {
  exportBackup,
  parseBackup,
  restoreBackup,
  type BackupRow,
  type DatabaseBackup,
} from "@/lib/db/backup";
import { createDb } from "@/lib/db/client";
import {
  changes,
  entities,
  models,
  platforms,
  rules,
  runs,
  settings,
  snapshots,
  sources,
} from "@/lib/db/schema";

const dirA = mkdtempSync(join(tmpdir(), "devpulse-backup-src-"));
const dirB = mkdtempSync(join(tmpdir(), "devpulse-backup-dst-"));

afterAll(() => {
  for (const dir of [dirA, dirB]) {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // En Windows el handle del archivo libSQL puede seguir tomado; el SO limpia el temp.
    }
  }
});

const at = new Date("2026-12-10T12:00:00.000Z");

describe("backup/restore (F10-08)", () => {
  it("exporta con fecha, restaura en base vacía y reemplaza destino", async () => {
    const src = createDb(`file:${join(dirA, "src.db")}`);
    await migrate(src.db, { migrationsFolder: "./drizzle" });
    await src.db.insert(platforms).values({ id: "p1", name: "OpenAI", kind: "provider" });
    await src.db.insert(rules).values({
      id: "rule-1",
      condition: "{}",
      severity: "high",
      explanation: "exp",
      test_case: "{}",
    });
    await src.db.insert(sources).values({
      id: "s1",
      platformId: "p1",
      kind: "rss",
      url: "https://example.com/feed.xml",
      enabled: true,
    });
    await src.db.insert(entities).values({
      id: "e1",
      platformId: "p1",
      entityType: "model",
      externalKey: "gpt-x",
      sourceId: "s1",
      firstSeenAt: at,
      lastSeenAt: at,
      matchedRule: "rule-1",
    });
    await src.db.insert(snapshots).values({
      id: "sn1",
      entityId: "e1",
      capturedAt: at,
      contentHash: "abc123",
      payload: { price: "3.00" },
    });
    await src.db.insert(changes).values({
      id: "c1",
      entityId: "e1",
      snapshotId: "sn1",
      changeType: "PRICE_CHANGED",
      severity: "high",
      confidence: 90,
      detectedAt: at,
      dedupeKey: "dup-1",
      changedFields: { price: { from: "2.00", to: "3.00" } },
    });
    await src.db.insert(models).values({
      id: "m1",
      entityId: "e1",
      name: "GPT X",
      provider: "OpenAI",
      inputPrice: "3.00",
      currency: "USD",
      capabilities: { vision: true },
      firstSeenAt: at,
      lastUpdatedAt: at,
    });
    await src.db.insert(settings).values({ key: "retention", value: { days: 30 }, updatedAt: at });
    await src.db.insert(runs).values({
      id: "r1",
      job: "collect",
      slotKey: "2026-12-10T12",
      startedAt: at,
      status: "ok",
      itemsFetched: 5,
    });

    const backup = await exportBackup(src.client, at);
    expect(backup.version).toBe(1);
    expect(backup.exportedAt).toBe("2026-12-10T12:00:00.000Z");
    expect(backup.tables.platforms).toHaveLength(1);
    expect(backup.tables.changes[0]?.confidence).toBe(90);
    expect(typeof backup.tables.snapshots[0]?.payload).toBe("string");

    const parsed = parseBackup(JSON.stringify(backup));
    expect(parsed.tables).toEqual(backup.tables);

    const dst = createDb(`file:${join(dirB, "dst.db")}`);
    await migrate(dst.db, { migrationsFolder: "./drizzle" });
    await dst.db.insert(platforms).values({ id: "junk", name: "Junk", kind: "other" });

    const counts = await restoreBackup(dst.client, parsed, { confirm: true });
    expect(counts.platforms).toBe(1);
    expect(counts.models).toBe(1);
    expect(counts.snapshots).toBe(1);

    const platformRows = await dst.db.select().from(platforms);
    expect(platformRows.map((p) => p.id)).toEqual(["p1"]);

    const entityRows = await dst.db.select().from(entities);
    expect(entityRows[0]?.matchedRule).toBe("rule-1");

    const modelRows = await dst.db.select().from(models);
    expect(modelRows[0]?.inputPrice).toBe("3.00");
    expect(modelRows[0]?.capabilities).toEqual({ vision: true });
    expect(modelRows[0]?.firstSeenAt.getTime()).toBe(at.getTime());

    const changeRows = await dst.db.select().from(changes);
    expect(changeRows[0]?.changeType).toBe("PRICE_CHANGED");
    expect(changeRows[0]?.changedFields).toEqual({ price: { from: "2.00", to: "3.00" } });

    const settingRows = await dst.db.select().from(settings);
    expect(settingRows).toHaveLength(1);
    expect(settingRows[0]?.value).toEqual({ days: 30 });
  });

  it("restore sin confirmación no toca la base", async () => {
    const dst = createDb(`file:${join(dirB, "dst2.db")}`);
    await migrate(dst.db, { migrationsFolder: "./drizzle" });
    const empty = parseBackup(
      JSON.stringify({ version: 1, exportedAt: at.toISOString(), tables: {} }),
    );
    await expect(restoreBackup(dst.client, empty, { confirm: false })).rejects.toThrow(
      /confirmación/,
    );
  });

  it("rechaza columna inválida sin ejecutar el batch", async () => {
    const dst = createDb(`file:${join(dirB, "dst3.db")}`);
    await migrate(dst.db, { migrationsFolder: "./drizzle" });
    await dst.db.insert(platforms).values({ id: "keep", name: "Keep", kind: "other" });

    const bad = {
      version: 1,
      exportedAt: at.toISOString(),
      tables: {
        platforms: [{ "bad-col": 1 } as unknown as BackupRow],
      },
    } as unknown as DatabaseBackup;
    await expect(restoreBackup(dst.client, bad, { confirm: true })).rejects.toThrow(
      /columna inválida/,
    );
    const rows = await dst.db.select().from(platforms);
    expect(rows.map((p) => p.id)).toEqual(["keep"]);
  });

  it("parseBackup valida versión, fecha, tablas y valores", () => {
    expect(() => parseBackup("no json")).toThrow(/JSON inválido/);
    expect(() =>
      parseBackup(JSON.stringify({ version: 2, exportedAt: at.toISOString(), tables: {} })),
    ).toThrow(/versión no soportada/);
    expect(() =>
      parseBackup(JSON.stringify({ version: 1, exportedAt: "ayer", tables: {} })),
    ).toThrow(/exportedAt inválido/);
    expect(() =>
      parseBackup(
        JSON.stringify({ version: 1, exportedAt: at.toISOString(), tables: { gems: [] } }),
      ),
    ).toThrow(/tabla desconocida/);
    expect(() =>
      parseBackup(
        JSON.stringify({
          version: 1,
          exportedAt: at.toISOString(),
          tables: { platforms: [{ id: true }] },
        }),
      ),
    ).toThrow(/valor inválido/);
  });
});
