// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { migrate } from "drizzle-orm/libsql/migrator";
import { count, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createDb, type Db } from "@/lib/db/client";
import { changes, entities, platforms, runs, snapshots, sources } from "@/lib/db/schema";
import { runRetention } from "@/lib/retention/cleanup";

const dir = mkdtempSync(join(tmpdir(), "devpulse-retention-"));
const url = `file:${join(dir, "test.db")}`;

const NOW = new Date("2026-12-07T12:00:00.000Z");
const DAY = 86_400_000;
const daysAgo = (n: number) => new Date(NOW.getTime() - n * DAY);

describe("limpieza por retención (F1-08 + F1-09)", () => {
  let db: Db;
  let client: ReturnType<typeof createDb>["client"];

  beforeAll(async () => {
    const created = createDb(url);
    db = created.db;
    client = created.client;
    await migrate(db, { migrationsFolder: "./drizzle" });

    await db.insert(platforms).values({ id: "p1", name: "P1", kind: "product" });
    await db.insert(sources).values({
      id: "s1",
      platformId: "p1",
      kind: "github_release",
      url: "https://example.com/s1",
    });
    await db.insert(entities).values({
      id: "e1",
      platformId: "p1",
      sourceId: "s1",
      entityType: "release",
      externalKey: "v1",
      firstSeenAt: daysAgo(60),
      lastSeenAt: daysAgo(1),
    });

    await db.insert(snapshots).values([
      {
        id: "snap-old",
        entityId: "e1",
        capturedAt: daysAgo(40),
        contentHash: "h-old",
        payload: { v: 1 },
      },
      {
        id: "snap-pinned",
        entityId: "e1",
        capturedAt: daysAgo(40),
        contentHash: "h-pinned",
        payload: { v: 2 },
      },
      {
        id: "snap-recent",
        entityId: "e1",
        capturedAt: daysAgo(5),
        contentHash: "h-recent",
        payload: { v: 3 },
      },
    ]);

    await db.insert(changes).values([
      {
        id: "change-old",
        entityId: "e1",
        snapshotId: "snap-old",
        changeType: "UPDATED",
        severity: "info",
        detectedAt: daysAgo(31),
        dedupeKey: "d-old",
        pinned: false,
      },
      {
        id: "change-pinned",
        entityId: "e1",
        snapshotId: "snap-pinned",
        changeType: "UPDATED",
        severity: "info",
        detectedAt: daysAgo(31),
        dedupeKey: "d-pinned",
        pinned: true,
      },
      {
        id: "change-recent",
        entityId: "e1",
        snapshotId: "snap-recent",
        changeType: "UPDATED",
        severity: "info",
        detectedAt: daysAgo(29),
        dedupeKey: "d-recent",
        pinned: false,
      },
    ]);

    await db.insert(runs).values([
      {
        id: "run-old",
        job: "collect",
        slotKey: "old",
        startedAt: daysAgo(40),
        status: "success",
      },
      {
        id: "run-recent",
        job: "collect",
        slotKey: "recent",
        startedAt: daysAgo(1),
        status: "success",
      },
    ]);
  });

  afterAll(() => {
    client.close();
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // En Windows el handle de libSQL puede seguir tomado; el SO limpia el temp.
    }
  });

  it("borra 31d, conserva 29d y pinned, respeta snapshots referenciados", async () => {
    const result = await runRetention(db, { now: NOW, days: 30 });

    expect(result.deletedChanges).toBe(1); // change-old
    expect(result.deletedSnapshots).toBe(1); // snap-old (ya sin cambios vivos)
    expect(result.deletedRuns).toBe(1); // run-old

    const remainingChanges = await db.select({ id: changes.id }).from(changes);
    const ids = remainingChanges.map((r) => r.id).sort();
    expect(ids).toEqual(["change-pinned", "change-recent"]);

    const remainingSnapshots = await db.select({ id: snapshots.id }).from(snapshots);
    expect(remainingSnapshots.map((r) => r.id).sort()).toEqual(["snap-pinned", "snap-recent"]);
  });

  it("registra la corrida de retención en runs", async () => {
    const [row] = await db.select().from(runs).where(eq(runs.job, "retention"));
    expect(row?.status).toBe("success");
  });

  it("un error de base aborta sin borrado parcial (rollback)", async () => {
    await db.insert(changes).values({
      id: "change-should-survive",
      entityId: "e1",
      snapshotId: "snap-pinned",
      changeType: "UPDATED",
      severity: "info",
      detectedAt: daysAgo(31),
      dedupeKey: "d-survive",
      pinned: false,
    });
    const [before] = await db.select({ n: count() }).from(changes);

    // Fuerza el fallo en el primer DELETE parcheando el tx de la transacción.
    const originalTransaction = client.transaction.bind(client);
    type Tx = Awaited<ReturnType<typeof client.transaction>>;
    let shouldFail = true;
    client.transaction = (async () => {
      const tx = (await originalTransaction()) as Tx;
      const originalExecute = tx.execute.bind(tx);
      tx.execute = ((stmt: Parameters<Tx["execute"]>[0]) => {
        const text = typeof stmt === "string" ? stmt : ((stmt as { sql?: string }).sql ?? "");
        if (shouldFail && /delete\s+from/i.test(text)) {
          return Promise.reject(new Error("forced db failure"));
        }
        return originalExecute(stmt);
      }) as Tx["execute"];
      return tx;
    }) as typeof client.transaction;

    await expect(runRetention(db, { now: NOW, days: 30 })).rejects.toThrow();
    shouldFail = false;

    const [after] = await db.select({ n: count() }).from(changes);
    expect(after?.n).toBe(before?.n);
    const [survivor] = await db
      .select({ id: changes.id })
      .from(changes)
      .where(eq(changes.id, "change-should-survive"));
    expect(survivor?.id).toBe("change-should-survive");
  });
});
