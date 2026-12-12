// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { migrate } from "drizzle-orm/libsql/migrator";
import { count, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createDb, type Db } from "@/lib/db/client";
import { platforms, sources } from "@/lib/db/schema";
import { PLATFORM_SEEDS, SOURCE_SEEDS, seedCatalog } from "@/lib/db/seed";

const dir = mkdtempSync(join(tmpdir(), "devpulse-seed-"));
const url = `file:${join(dir, "test.db")}`;

describe("seed idempotente (F1-04)", () => {
  let db: Db;
  let client: ReturnType<typeof createDb>["client"];

  beforeAll(async () => {
    const created = createDb(url);
    db = created.db;
    client = created.client;
    await migrate(db, { migrationsFolder: "./drizzle" });
  });

  afterAll(() => {
    client.close();
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // En Windows el handle de libSQL puede seguir tomado; el SO limpia el temp.
    }
  });

  it("inserta el catálogo la primera vez", async () => {
    await seedCatalog(db);
    const [p] = await db.select({ n: count() }).from(platforms);
    const [s] = await db.select({ n: count() }).from(sources);
    expect(p?.n).toBe(PLATFORM_SEEDS.length);
    expect(s?.n).toBe(SOURCE_SEEDS.length);
  });

  it("correrlo de nuevo no duplica registros", async () => {
    await seedCatalog(db);
    await seedCatalog(db);
    const [p] = await db.select({ n: count() }).from(platforms);
    const [s] = await db.select({ n: count() }).from(sources);
    expect(p?.n).toBe(PLATFORM_SEEDS.length);
    expect(s?.n).toBe(SOURCE_SEEDS.length);
  });

  it("mantiene la relación fuente → plataforma", async () => {
    const [row] = await db
      .select({ platformId: sources.platformId })
      .from(sources)
      .where(eq(sources.id, "openrouter-models"));
    expect(row?.platformId).toBe("openrouter");
  });

  it("siembra Zen y Go como plataformas/fuentes model_catalog separadas", async () => {
    const zen = SOURCE_SEEDS.find((s) => s.id === "opencode-zen-models");
    const go = SOURCE_SEEDS.find((s) => s.id === "opencode-go-models");
    expect(zen).toMatchObject({
      platformId: "opencode-zen",
      kind: "model_catalog",
      url: "https://opencode.ai/inference/v1/models",
      enabled: true,
    });
    expect(go).toMatchObject({
      platformId: "opencode-go",
      kind: "model_catalog",
      url: "https://opencode.ai/inference/go/v1/models",
      enabled: true,
    });

    const [zenRow] = await db
      .select({ platformId: sources.platformId })
      .from(sources)
      .where(eq(sources.id, "opencode-zen-models"));
    const [goRow] = await db
      .select({ platformId: sources.platformId })
      .from(sources)
      .where(eq(sources.id, "opencode-go-models"));
    expect(zenRow?.platformId).toBe("opencode-zen");
    expect(goRow?.platformId).toBe("opencode-go");
    expect(PLATFORM_SEEDS.some((p) => p.id === "opencode-zen")).toBe(true);
    expect(PLATFORM_SEEDS.some((p) => p.id === "opencode-go")).toBe(true);
  });
});
