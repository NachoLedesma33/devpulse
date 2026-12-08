// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { migrate } from "drizzle-orm/libsql/migrator";
import { count } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { RssAdapter } from "@/lib/collectors/adapters/rss";
import { persistDocuments } from "@/lib/collectors/ingest";
import type { FetchContext, NormalizedDocument } from "@/lib/collectors/types";
import { createDb, type Db } from "@/lib/db/client";
import { entities, snapshots } from "@/lib/db/schema";
import { seedCatalog } from "@/lib/db/seed";

const dir = mkdtempSync(join(tmpdir(), "devpulse-ingest-"));
const url = `file:${join(dir, "test.db")}`;

function feed(itemBSummary: string): string {
  return `<?xml version="1.0"?><rss version="2.0"><channel>
<item><title>A</title><link>https://example.com/a</link><guid>g-a</guid><pubDate>Mon, 08 Dec 2026 12:00:00 GMT</pubDate><description>desc a</description></item>
<item><title>B</title><link>https://example.com/b</link><guid>g-b</guid><description>${itemBSummary}</description></item>
</channel></rss>`;
}

function makeCtx(body: string): FetchContext {
  return {
    allowlist: ["example.com"],
    timeoutMs: 10_000,
    maxBytes: 2_000_000,
    userAgent: "DevPulse/1.0",
    now: new Date("2026-12-08T00:00:00.000Z"),
    fetch: async () => ({
      status: 200,
      headers: { "content-type": "application/rss+xml" },
      body,
      url: "https://example.com/feed.xml",
      truncated: false,
    }),
  };
}

async function docsFromFeed(adapter: RssAdapter, body: string): Promise<NormalizedDocument[]> {
  const raws = await adapter.fetch(makeCtx(body));
  return Promise.all(raws.map((raw) => adapter.normalize(raw)));
}

describe("persistDocuments (F2-07)", () => {
  let db: Db;
  let client: ReturnType<typeof createDb>["client"];
  const adapter = new RssAdapter({
    id: "opencode-changelog",
    kind: "rss",
    url: "https://example.com/feed.xml",
    entityType: "changelog",
  });
  const T0 = Date.parse("2026-12-08T00:00:00.000Z");

  beforeAll(async () => {
    const created = createDb(url);
    db = created.db;
    client = created.client;
    await migrate(db, { migrationsFolder: "./drizzle" });
    await seedCatalog(db);
  });

  afterAll(() => {
    client.close();
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // En Windows el handle de libSQL puede seguir tomado; el SO limpia el temp.
    }
  });

  it("una corrida real guarda entities + snapshots", async () => {
    const docs = await docsFromFeed(adapter, feed("desc b"));
    const result = await persistDocuments({
      db,
      sourceId: "opencode-changelog",
      platformId: "opencode",
      now: T0,
      docs,
    });
    expect(result).toMatchObject({
      itemsFetched: 2,
      entitiesCreated: 2,
      entitiesUpdated: 0,
      snapshotsInserted: 2,
    });
    const [e] = await db.select({ n: count() }).from(entities);
    const [s] = await db.select({ n: count() }).from(snapshots);
    expect(e?.n).toBe(2);
    expect(s?.n).toBe(2);
  });

  it("una segunda corrida idéntica no duplica entidades ni snapshots", async () => {
    const docs = await docsFromFeed(adapter, feed("desc b"));
    const result = await persistDocuments({
      db,
      sourceId: "opencode-changelog",
      platformId: "opencode",
      now: T0 + 30 * 60 * 1000,
      docs,
    });
    expect(result).toMatchObject({
      entitiesCreated: 0,
      entitiesUpdated: 2,
      snapshotsInserted: 0,
    });
    const [e] = await db.select({ n: count() }).from(entities);
    const [s] = await db.select({ n: count() }).from(snapshots);
    expect(e?.n).toBe(2);
    expect(s?.n).toBe(2);
  });

  it("contenido nuevo: reusa entidad y guarda solo el snapshot que cambió", async () => {
    const docs = await docsFromFeed(adapter, feed("desc b v2"));
    const result = await persistDocuments({
      db,
      sourceId: "opencode-changelog",
      platformId: "opencode",
      now: T0 + 60 * 60 * 1000,
      docs,
    });
    expect(result).toMatchObject({
      entitiesCreated: 0,
      entitiesUpdated: 2,
      snapshotsInserted: 1,
    });
    const [e] = await db.select({ n: count() }).from(entities);
    const [s] = await db.select({ n: count() }).from(snapshots);
    expect(e?.n).toBe(2);
    expect(s?.n).toBe(3);
  });
});
