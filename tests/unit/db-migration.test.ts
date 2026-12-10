// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createDb } from "@/lib/db/client";

const dir = mkdtempSync(join(tmpdir(), "devpulse-migrate-"));
const url = `file:${join(dir, "test.db")}`;

const EXPECTED_TABLES = [
  "changes",
  "entities",
  "models",
  "notifications",
  "platforms",
  "promotions",
  "releases",
  "rules",
  "runs",
  "settings",
  "snapshots",
  "sources",
] as const;

describe("migración desde cero (F1-03)", () => {
  let client: ReturnType<typeof createDb>["client"];

  beforeAll(async () => {
    const created = createDb(url);
    client = created.client;
    await migrate(created.db, { migrationsFolder: "./drizzle" });
  });

  afterAll(() => {
    client.close();
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // En Windows el handle de libSQL puede seguir tomado; el SO limpia el temp.
    }
  });

  it("crea todas las tablas del esquema", async () => {
    const result = await client.execute(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '__drizzle%' ORDER BY name",
    );
    const tables = result.rows.map((row) => String(row.name)).sort();
    expect(tables).toEqual([...EXPECTED_TABLES]);
  });

  it("crea las foreign keys de changes y entities", async () => {
    const changesFks = await client.execute("PRAGMA foreign_key_list('changes')");
    // entity_id, snapshot_id, previous_snapshot_id
    expect(changesFks.rows).toHaveLength(3);

    const entitiesFks = await client.execute("PRAGMA foreign_key_list('entities')");
    // platform_id, source_id, matched_rule
    expect(entitiesFks.rows).toHaveLength(3);
  });

  it("respeta el índice único de deduplicación de cambios", async () => {
    const unique = await client.execute(
      "SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'changes_dedupe_key_unique'",
    );
    expect(unique.rows).toHaveLength(1);
  });
});
