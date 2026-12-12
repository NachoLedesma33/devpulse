// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createDb, type Db } from "@/lib/db/client";
import {
  changes,
  entities,
  models,
  platforms,
  releases,
  runs,
  snapshots,
  sources,
} from "@/lib/db/schema";
import {
  getChange,
  getChangeDetail,
  getEntityByKey,
  getLatestSourceRun,
  getModel,
  listModels,
  listPlatforms,
  listRecentChanges,
  listRecentRuns,
  listReleases,
  listSourcesWithPlatform,
  listEntityTypes,
  searchChanges,
  searchEntities,
} from "@/lib/db/repositories";

const dir = mkdtempSync(join(tmpdir(), "devpulse-repos-"));
const url = `file:${join(dir, "test.db")}`;

const t = (day: number) => new Date(`2026-12-${String(day).padStart(2, "0")}T00:00:00.000Z`);

describe("repositorios de lectura (F1-10)", () => {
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
    await db.insert(entities).values([
      {
        id: "e1",
        platformId: "p1",
        sourceId: "s1",
        entityType: "model",
        externalKey: "m1",
        firstSeenAt: t(1),
        lastSeenAt: t(5),
      },
      {
        id: "e2",
        platformId: "p1",
        sourceId: "s1",
        entityType: "release",
        externalKey: "r1",
        firstSeenAt: t(2),
        lastSeenAt: t(5),
      },
    ]);

    await db.insert(snapshots).values([
      { id: "snap-1", entityId: "e1", capturedAt: t(3), contentHash: "a", payload: {} },
      { id: "snap-2", entityId: "e1", capturedAt: t(4), contentHash: "b", payload: {} },
    ]);

    await db.insert(changes).values([
      {
        id: "c-old",
        entityId: "e1",
        snapshotId: "snap-1",
        changeType: "UPDATED",
        severity: "info",
        detectedAt: t(3),
        dedupeKey: "k-old",
        pinned: false,
      },
      {
        id: "c-new",
        entityId: "e1",
        snapshotId: "snap-2",
        changeType: "PRICE_CHANGED",
        severity: "high",
        summary: "Precio actualizado en Alpha",
        detectedAt: t(6),
        dedupeKey: "k-new",
        pinned: true,
      },
    ]);

    await db.insert(models).values([
      {
        id: "mod-a",
        entityId: "e1",
        name: "Alpha",
        provider: "acme",
        firstSeenAt: t(1),
        lastUpdatedAt: t(5),
      },
    ]);

    await db.insert(releases).values([
      {
        id: "rel-1",
        entityId: "e2",
        version: "1.0.0",
        channel: "cli",
        publishedAt: t(2),
      },
    ]);

    await db.insert(runs).values([
      {
        id: "run-old",
        job: "collect:s1",
        slotKey: "slot-1",
        startedAt: t(3),
        finishedAt: t(3),
        status: "success",
        itemsFetched: 10,
        changesDetected: 1,
      },
      {
        id: "run-new",
        job: "collect:s1",
        slotKey: "slot-2",
        startedAt: t(7),
        finishedAt: t(7),
        status: "error",
        itemsFetched: 0,
        changesDetected: 0,
        errorCode: "FETCH_FAILED",
        errorMessage: "boom",
      },
      {
        id: "run-retention",
        job: "retention",
        slotKey: "slot-3",
        startedAt: t(8),
        finishedAt: t(8),
        status: "success",
        itemsFetched: 2,
        changesDetected: 0,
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

  it("listRecentChanges ordena por detected_at desc y respeta limit", async () => {
    const rows = await listRecentChanges(db, { limit: 1 });
    expect(rows.map((r) => r.id)).toEqual(["c-new"]);
  });

  it("listRecentChanges filtra por pinned", async () => {
    const pinned = await listRecentChanges(db, { pinned: true });
    expect(pinned.map((r) => r.id)).toEqual(["c-new"]);
  });

  it("getChange devuelve el cambio por id", async () => {
    const row = await getChange(db, "c-old");
    expect(row?.changeType).toBe("UPDATED");
  });

  it("listModels filtra por provider; getModel por id", async () => {
    const all = await listModels(db);
    expect(all.map((m) => m.id)).toEqual(["mod-a"]);
    expect((await listModels(db, { provider: "other" })).length).toBe(0);
    expect((await getModel(db, "mod-a"))?.name).toBe("Alpha");
  });

  it("listReleases y getEntityByKey", async () => {
    const rels = await listReleases(db, { entityId: "e2" });
    expect(rels.map((r) => r.version)).toEqual(["1.0.0"]);
    const entity = await getEntityByKey(db, "p1", "release", "r1");
    expect(entity?.id).toBe("e2");
  });

  it("searchChanges ordena desc y filtra por plataforma, tipo, severidad y fechas", async () => {
    const all = await searchChanges(db);
    expect(all.map((r) => r.change.id)).toEqual(["c-new", "c-old"]);

    const byPlatform = await searchChanges(db, { platformId: "p1" });
    expect(byPlatform).toHaveLength(2);
    expect((await searchChanges(db, { platformId: "p2" })).length).toBe(0);

    expect(
      (await searchChanges(db, { changeType: "PRICE_CHANGED" })).map((r) => r.change.id),
    ).toEqual(["c-new"]);
    expect((await searchChanges(db, { severity: "high" })).map((r) => r.change.id)).toEqual([
      "c-new",
    ]);

    const inRange = await searchChanges(db, {
      from: t(5).getTime(),
      to: t(30).getTime(),
    });
    expect(inRange.map((r) => r.change.id)).toEqual(["c-new"]);

    expect((await searchChanges(db, { q: "M1" })).map((r) => r.change.id)).toEqual([
      "c-new",
      "c-old",
    ]);
    expect((await searchChanges(db, { q: "alpha" })).map((r) => r.change.id)).toEqual(["c-new"]);
    expect((await searchChanges(db, { q: "no-existe" })).length).toBe(0);

    expect((await searchChanges(db, { offset: 1 })).map((r) => r.change.id)).toEqual(["c-old"]);
    expect((await searchChanges(db, { offset: 99 })).length).toBe(0);
  });

  it("getChangeDetail devuelve cambio, entidad y snapshot; listPlatforms lista plataformas", async () => {
    const detail = await getChangeDetail(db, "c-new");
    expect(detail?.change.id).toBe("c-new");
    expect(detail?.entity.id).toBe("e1");
    expect(detail?.snapshot?.id).toBe("snap-2");
    expect(await getChangeDetail(db, "missing")).toBeUndefined();

    expect((await listPlatforms(db)).map((p) => p.id)).toEqual(["p1"]);
  });

  it("listSourcesWithPlatform une fuentes con su plataforma", async () => {
    const rows = await listSourcesWithPlatform(db);
    expect(rows.map((r) => r.source.id)).toEqual(["s1"]);
    expect(rows[0]?.platform.id).toBe("p1");
    expect(rows[0]?.source.kind).toBe("github_release");
  });

  it("getLatestSourceRun devuelve la corrida más nueva de collect:<sourceId>", async () => {
    const latest = await getLatestSourceRun(db, "s1");
    expect(latest?.id).toBe("run-new");
    expect(latest?.status).toBe("error");
    expect(await getLatestSourceRun(db, "missing")).toBeUndefined();
  });

  it("listRecentRuns ordena desc, filtra por job y respeta limit", async () => {
    expect((await listRecentRuns(db)).map((r) => r.id)).toEqual([
      "run-retention",
      "run-new",
      "run-old",
    ]);
    expect((await listRecentRuns(db, { job: "collect:s1" })).map((r) => r.id)).toEqual([
      "run-new",
      "run-old",
    ]);
    expect((await listRecentRuns(db, { limit: 1 })).map((r) => r.id)).toEqual(["run-retention"]);
  });

  it("searchEntities filtra por tipo, plataforma y texto; listEntityTypes lista tipos", async () => {
    expect((await searchEntities(db, { query: "m1" })).map((r) => r.entity.id)).toEqual(["e1"]);
    expect((await searchEntities(db, { entityType: "release" })).map((r) => r.entity.id)).toEqual([
      "e2",
    ]);
    expect((await searchEntities(db, { platformId: "p2" })).length).toBe(0);
    expect((await searchEntities(db, { query: "no-existe" })).length).toBe(0);

    const all = await searchEntities(db, { limit: 1, offset: 1 });
    expect(all).toHaveLength(1);
    expect((await searchEntities(db))[0]?.platform.name).toBe("P1");

    expect(await listEntityTypes(db)).toEqual(["model", "release"]);
  });

  it("searchChanges filtra por entityId (historial por entidad)", async () => {
    expect((await searchChanges(db, { entityId: "e1" })).map((r) => r.change.id)).toEqual([
      "c-new",
      "c-old",
    ]);
    expect((await searchChanges(db, { entityId: "e2" })).length).toBe(0);
  });
});
