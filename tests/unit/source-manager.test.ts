// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createDb, type Db } from "@/lib/db/client";
import { platforms } from "@/lib/db/schema";
import {
  createSource,
  disableSource,
  getSource,
  listSources,
  updateSource,
} from "@/lib/collectors/source-manager";
import type { SourceCreateInput } from "@/lib/validation/source";

const dir = mkdtempSync(join(tmpdir(), "devpulse-sources-"));
const url = `file:${join(dir, "test.db")}`;

const base: SourceCreateInput = {
  id: "test-source",
  platformId: "opencode",
  kind: "github_release",
  url: "https://api.github.com/repos/sst/opencode/releases",
  intervalMinutes: 30,
};

describe("SourceManager (F1-05)", () => {
  let db: Db;
  let client: ReturnType<typeof createDb>["client"];

  beforeAll(async () => {
    const created = createDb(url);
    db = created.db;
    client = created.client;
    await migrate(db, { migrationsFolder: "./drizzle" });
    await db.insert(platforms).values({
      id: "opencode",
      name: "OpenCode",
      kind: "product",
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

  it("crea una fuente válida", async () => {
    const row = await createSource(db, base);
    expect(row.id).toBe("test-source");
    expect(row.enabled).toBe(true);
    expect(row.intervalMinutes).toBe(30);
  });

  it("rechaza una url inválida", async () => {
    await expect(createSource(db, { ...base, id: "bad-url", url: "no-es-url" })).rejects.toThrow();
    expect(await getSource(db, "bad-url")).toBeUndefined();
  });

  it("rechaza un kind fuera del conjunto", async () => {
    await expect(
      createSource(db, {
        ...base,
        id: "bad-kind",
        kind: "ftp" as unknown as SourceCreateInput["kind"],
      }),
    ).rejects.toThrow();
  });

  it("edita la fuente y deshabilita", async () => {
    const updated = await updateSource(db, "test-source", {
      intervalMinutes: 60,
    });
    expect(updated.intervalMinutes).toBe(60);

    const disabled = await disableSource(db, "test-source");
    expect(disabled.enabled).toBe(false);
  });

  it("lista solo habilitadas cuando se pide", async () => {
    await updateSource(db, "test-source", { enabled: true });
    const all = await listSources(db);
    const enabled = await listSources(db, { enabledOnly: true });
    expect(all.length).toBeGreaterThanOrEqual(1);
    expect(enabled.every((s) => s.enabled)).toBe(true);
  });
});
