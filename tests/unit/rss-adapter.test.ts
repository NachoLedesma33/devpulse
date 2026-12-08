// @vitest-environment node
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { RssAdapter } from "@/lib/collectors/adapters/rss";
import type { FetchContext } from "@/lib/collectors/types";

const fixture = readFileSync("tests/fixtures/rss-2items.xml", "utf8");
const URL = "https://example.com/feed.xml";

const make = (body: string, status = 200) => {
  const adapter = new RssAdapter({
    id: "example-feed",
    kind: "rss",
    url: URL,
    entityType: "changelog",
  });
  const ctx: FetchContext = {
    allowlist: ["example.com"],
    timeoutMs: 10_000,
    maxBytes: 2 * 1024 * 1024,
    userAgent: "DevPulse/1.0",
    now: new Date("2026-12-08T00:00:00.000Z"),
    fetch: async () => ({
      status,
      headers: { "content-type": "application/rss+xml" },
      body,
      url: URL,
      truncated: false,
    }),
  };
  return { adapter, ctx };
};

describe("RssAdapter (F2-04)", () => {
  it("parsea 2 ítems RSS conservando el orden", async () => {
    const { adapter, ctx } = make(fixture);
    const docs = await adapter.fetch(ctx);
    expect(docs).toHaveLength(2);
    const keys = await Promise.all(docs.map(async (d) => (await adapter.normalize(d)).externalKey));
    expect(keys).toEqual(["opencode-v2.4.5", "opencode-v2.4.4"]);
  });

  it("normaliza fechas RFC-822 a epoch ms UTC con zona horaria", async () => {
    const { adapter, ctx } = make(fixture);
    const [first, second] = await adapter.fetch(ctx);
    const a = await adapter.normalize(first!);
    const b = await adapter.normalize(second!);

    // 2026-12-04 20:55:08 -0300 == 2026-12-04T23:55:08Z
    expect(a.publishedAt).toBe(Date.parse("2026-12-04T23:55:08.000Z"));
    expect(b.publishedAt).toBe(Date.parse("2026-12-03T00:37:51.000Z"));
  });

  it("mapea título, link, guid y summary", async () => {
    const { adapter, ctx } = make(fixture);
    const [first] = await adapter.fetch(ctx);
    const doc = await adapter.normalize(first!);
    expect(doc.entityType).toBe("changelog");
    expect(doc.title).toBe("v2.4.5");
    expect(doc.canonicalUrl).toBe("https://github.com/anomalyco/opencode/releases/tag/v2.4.5");
    expect(doc.summary).toBe("MCP servers survive dropped connections & more.");
    expect(doc.fields).toMatchObject({ guid: "opencode-v2.4.5", source: "rss" });
  });

  it("normalize es estable: mismo input ⇒ mismo hash", async () => {
    const { adapter, ctx } = make(fixture);
    const [first] = await adapter.fetch(ctx);
    const a = await adapter.normalize(first!);
    const b = await adapter.normalize(first!);
    expect(a.contentHash).toBe(b.contentHash);
  });

  it("un ítem sin fecha no rompe y cae en fallback de clave", async () => {
    const xml =
      "<rss><channel><item><title>Sin fecha</title><link>https://example.com/x</link></item></channel></rss>";
    const { adapter, ctx } = make(xml);
    const [doc] = await adapter.fetch(ctx);
    const normalized = await adapter.normalize(doc!);
    expect(normalized.publishedAt).toBeUndefined();
    expect(normalized.externalKey).toBe("https://example.com/x");
  });

  it("soporta Atom: <entry>, <link href> y <published> ISO", async () => {
    const atom = `<?xml version="1.0" encoding="utf-8"?>
      <feed xmlns="http://www.w3.org/2005/Atom">
        <entry>
          <title>Release 1.0</title>
          <link rel="alternate" href="https://example.com/r/1"/>
          <id>tag:example.com,2026:1</id>
          <published>2026-12-01T10:00:00.000Z</published>
          <summary>Primera release</summary>
        </entry>
      </feed>`;
    const { adapter, ctx } = make(atom);
    const docs = await adapter.fetch(ctx);
    expect(docs).toHaveLength(1);
    const doc = await adapter.normalize(docs[0]!);
    expect(doc.title).toBe("Release 1.0");
    expect(doc.canonicalUrl).toBe("https://example.com/r/1");
    expect(doc.externalKey).toBe("tag:example.com,2026:1");
    expect(doc.publishedAt).toBe(Date.parse("2026-12-01T10:00:00.000Z"));
  });

  it("respuesta no 2xx no produce documentos", async () => {
    const { adapter, ctx } = make("<rss></rss>", 500);
    expect(await adapter.fetch(ctx)).toEqual([]);
  });
});
