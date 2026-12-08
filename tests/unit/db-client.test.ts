// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, describe, expect, it } from "vitest";

import { createDb } from "@/lib/db/client";
import { settings } from "@/lib/db/schema";

const dir = mkdtempSync(join(tmpdir(), "devpulse-db-"));
const url = `file:${join(dir, "test.db")}`;

afterAll(() => {
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {
    // En Windows el handle del archivo libSQL puede seguir tomado; el SO limpia el temp.
  }
});

describe("db client (F1-01)", () => {
  it("migra desde cero y lee una tabla", async () => {
    const { client, db } = createDb(url);

    await migrate(db, { migrationsFolder: "./drizzle" });

    const updatedAt = new Date("2026-12-07T00:00:00.000Z");
    await db.insert(settings).values({ key: "retention", value: { days: 30 }, updatedAt });

    const rows = await db.select().from(settings);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.key).toBe("retention");
    expect(rows[0]?.value).toEqual({ days: 30 });
    expect(rows[0]?.updatedAt).toEqual(updatedAt);

    client.close();
  });
});
