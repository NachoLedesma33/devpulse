// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { migrate } from "drizzle-orm/libsql/migrator";
import { count, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { RssAdapter } from "@/lib/collectors/adapters/rss";
import { runCollection } from "@/lib/collectors/collect";
import { SsrfError } from "@/lib/collectors/http";
import type { FetchContext } from "@/lib/collectors/types";
import { createDb, type Db } from "@/lib/db/client";
import { entities, runs } from "@/lib/db/schema";
import { seedCatalog } from "@/lib/db/seed";

const dir = mkdtempSync(join(tmpdir(), "devpulse-collect-"));
const url = `file:${join(dir, "test.db")}`;
const FEED = `<?xml version="1.0"?><rss version="2.0"><channel>
<item><title>A</title><link>https://example.com/a</link><guid>g-a</guid><pubDate>Mon, 08 Dec 2026 12:00:00 GMT</pubDate></item>
<item><title>B</title><link>https://example.com/b</link><guid>g-b</guid></item>
</channel></rss>`;

function ctxWith(fetchImpl: FetchContext["fetch"]): FetchContext {
  return {
    allowlist: ["example.com"],
    timeoutMs: 10_000,
    maxBytes: 2_000_000,
    userAgent: "DevPulse/1.0",
    now: new Date("2026-12-08T00:00:00.000Z"),
    fetch: fetchImpl,
  };
}

const okFetch: FetchContext["fetch"] = async () => ({
  status: 200,
  headers: { "content-type": "application/rss+xml" },
  body: FEED,
  url: "https://example.com/feed.xml",
  truncated: false,
});

function adapter(): RssAdapter {
  return new RssAdapter({
    id: "opencode-changelog",
    kind: "rss",
    url: "https://example.com/feed.xml",
    entityType: "changelog",
  });
}

const source = { id: "opencode-changelog", platformId: "opencode", kind: "rss" };
const T0 = Date.parse("2026-12-08T00:00:00.000Z");

describe("runCollection (F2-08)", () => {
  let db: Db;
  let client: ReturnType<typeof createDb>["client"];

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

  it("registra un run exitoso con items_fetched y finished_at", async () => {
    const result = await runCollection({
      db,
      source,
      adapter: adapter(),
      ctx: ctxWith(okFetch),
      job: "collect",
      slotKey: "2026-12-08T00:00",
      now: T0,
      finishedAt: T0 + 4200,
    });
    expect(result).toMatchObject({ status: "success", skipped: false, itemsFetched: 2 });
    const [row] = await db.select().from(runs).where(eq(runs.id, result.runId));
    expect(row?.status).toBe("success");
    expect(row?.itemsFetched).toBe(2);
    expect(row?.finishedAt).toBeInstanceOf(Date);
  });

  it("el mismo slotKey no reprocesa (idempotencia por slot)", async () => {
    const result = await runCollection({
      db,
      source,
      adapter: adapter(),
      ctx: ctxWith(okFetch),
      job: "collect",
      slotKey: "2026-12-08T00:00",
      now: T0 + 1000,
    });
    expect(result).toMatchObject({ status: "success", skipped: true, itemsFetched: 2 });
    const [r] = await db.select({ n: count() }).from(runs);
    expect(r?.n).toBe(1);
  });

  it("un error de red queda como status='error' con código, sin propagar", async () => {
    const failFetch: FetchContext["fetch"] = async () => {
      throw new SsrfError("ip", "10.0.0.1");
    };
    const result = await runCollection({
      db,
      source,
      adapter: adapter(),
      ctx: ctxWith(failFetch),
      job: "collect",
      slotKey: "2026-12-08T00:30",
      now: T0 + 30 * 60 * 1000,
    });
    expect(result).toMatchObject({ status: "error", errorCode: "SSRF", skipped: false });
    const [row] = await db.select().from(runs).where(eq(runs.id, result.runId));
    expect(row?.status).toBe("error");
    expect(row?.errorCode).toBe("SSRF");
    expect(row?.errorMessage).toBeTruthy();
    expect(row?.finishedAt).toBeInstanceOf(Date);
  });

  it("el slot siguiente se recupera y no duplica entidades", async () => {
    const result = await runCollection({
      db,
      source,
      adapter: adapter(),
      ctx: ctxWith(okFetch),
      job: "collect",
      slotKey: "2026-12-08T01:00",
      now: T0 + 60 * 60 * 1000,
    });
    expect(result).toMatchObject({ status: "success", skipped: false });
    const [e] = await db.select({ n: count() }).from(entities);
    expect(e?.n).toBe(2);
  });
});
