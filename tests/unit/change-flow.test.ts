// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { count, eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { detectAndPersistChanges } from "@/lib/changes/flow";
import { persistDocuments } from "@/lib/collectors/ingest";
import type { NormalizedDocument } from "@/lib/collectors/types";
import { createDb, type Db } from "@/lib/db/client";
import { changes } from "@/lib/db/schema";
import { seedCatalog } from "@/lib/db/seed";

const dir = mkdtempSync(join(tmpdir(), "devpulse-changeflow-"));
const url = `file:${join(dir, "test.db")}`;

function doc(
  fields: Record<string, unknown>,
  contentHash: string,
  title = "Model 1",
): NormalizedDocument {
  return {
    entityType: "model",
    externalKey: "m1",
    title,
    canonicalUrl: "https://example.com/m1",
    fields,
    contentHash,
  };
}

const T = (min: number) => Date.parse("2026-12-08T00:00:00.000Z") + min * 60_000;

describe("change flow: snapshot → diff → persistencia → relectura (F3)", () => {
  let db: Db;
  let client: ReturnType<typeof createDb>["client"];
  let entityId: string;

  beforeAll(async () => {
    const created = createDb(url);
    db = created.db;
    client = created.client;
    await migrate(db, { migrationsFolder: "./drizzle" });
    await seedCatalog(db);

    const persisted = await persistDocuments({
      db,
      sourceId: "opencode-releases",
      platformId: "opencode",
      now: T(0),
      docs: [doc({ version: "1.0.0" }, "h1")],
    });
    entityId = persisted.entityIds[0]!;

    await persistDocuments({
      db,
      sourceId: "opencode-releases",
      platformId: "opencode",
      now: T(1),
      docs: [doc({ version: "1.1.0" }, "h2")],
    });
    await persistDocuments({
      db,
      sourceId: "opencode-releases",
      platformId: "opencode",
      now: T(2),
      docs: [doc({ price: "4" }, "h3")],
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

  it("F3-06: serie A→B→C conserva previous_snapshot_id en cada paso", async () => {
    const { inserted, skipped } = await detectAndPersistChanges({ db, entityId });
    expect(inserted).toBe(3);
    expect(skipped).toBe(0);

    const rows = await db.select().from(changes).where(eq(changes.entityId, entityId));
    const ordered = rows.slice().sort((a, b) => a.detectedAt.getTime() - b.detectedAt.getTime());

    expect(ordered.map((c) => c.changeType)).toEqual([
      "CREATED",
      "VERSION_RELEASED",
      "PRICE_CHANGED",
    ]);
    expect(ordered[0]?.previousSnapshotId).toBeNull();
    expect(ordered[1]?.previousSnapshotId).toBe(ordered[0]?.snapshotId);
    expect(ordered[2]?.previousSnapshotId).toBe(ordered[1]?.snapshotId);
  });

  it("F3-05: reprocesar la misma serie inserta 0 cambios nuevos", async () => {
    const { inserted, skipped } = await detectAndPersistChanges({ db, entityId });
    expect(inserted).toBe(0);
    expect(skipped).toBe(3);
    const [c] = await db.select({ n: count() }).from(changes);
    expect(c?.n).toBe(3);
  });

  it("F3-08: cada cambio persistido tiene evidence_url y snapshot de origen", async () => {
    const rows = await db.select().from(changes).where(eq(changes.entityId, entityId));
    for (const row of rows) {
      expect(row.evidenceUrl).toBe("https://example.com/m1");
      expect(row.snapshotId).toBeTruthy();
    }
  });
});
