// @vitest-environment node
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { HtmlAdapter } from "@/lib/collectors/adapters/html";
import type { FetchContext } from "@/lib/collectors/types";

const fixture = readFileSync("tests/fixtures/html-changelog.html", "utf8");
const URL = "https://example.com/changelog";

const selectors = {
  item: "article.entry",
  title: "h2.entry-title",
  link: "a.entry-link",
  date: "time.entry-date",
  dateAttr: "datetime",
  summary: "p.entry-summary",
  idAttr: "data-id",
};

const make = (body: string, status = 200) => {
  const adapter = new HtmlAdapter({
    id: "example-changelog",
    kind: "html",
    url: URL,
    entityType: "changelog",
    selectors,
  });
  const ctx: FetchContext = {
    allowlist: ["example.com"],
    timeoutMs: 10_000,
    maxBytes: 2 * 1024 * 1024,
    userAgent: "DevPulse/1.0",
    now: new Date("2026-12-08T00:00:00.000Z"),
    fetch: async () => ({
      status,
      headers: { "content-type": "text/html" },
      body,
      url: URL,
      truncated: false,
    }),
  };
  return { adapter, ctx };
};

describe("HtmlAdapter (F2-05)", () => {
  it("extrae solo los ítems declarados, conservando el orden", async () => {
    const { adapter, ctx } = make(fixture);
    const docs = await adapter.fetch(ctx);
    expect(docs).toHaveLength(2);
    const keys = await Promise.all(docs.map(async (d) => (await adapter.normalize(d)).externalKey));
    expect(keys).toEqual(["oc-v2.4.5", "oc-v2.4.4"]);
  });

  it("mapea campos declarados y fecha por atributo datetime a UTC", async () => {
    const { adapter, ctx } = make(fixture);
    const [first] = await adapter.fetch(ctx);
    const doc = await adapter.normalize(first!);
    expect(doc.entityType).toBe("changelog");
    expect(doc.title).toBe("v2.4.5");
    expect(doc.canonicalUrl).toBe("https://example.com/changelog/v2.4.5");
    expect(doc.summary).toBe("MCP servers survive dropped connections.");
    expect(doc.publishedAt).toBe(Date.parse("2026-12-04T23:55:08.000Z"));
  });

  it("nunca extrae todo el texto: ignora nodos no declarados", async () => {
    const { adapter, ctx } = make(fixture);
    const [first] = await adapter.fetch(ctx);
    const doc = await adapter.normalize(first!);
    expect(doc.summary).not.toContain("Metadata que no debe recolectarse");
  });

  it("normalize es estable: mismo input ⇒ mismo hash", async () => {
    const { adapter, ctx } = make(fixture);
    const [first] = await adapter.fetch(ctx);
    const a = await adapter.normalize(first!);
    const b = await adapter.normalize(first!);
    expect(a.contentHash).toBe(b.contentHash);
  });

  it("un ítem sin nodo de fecha no rompe", async () => {
    const html = `<article class="entry" data-id="x"><h2 class="entry-title">Sin fecha</h2><a class="entry-link" href="https://example.com/x">x</a></article>`;
    const { adapter, ctx } = make(html);
    const [doc] = await adapter.fetch(ctx);
    const normalized = await adapter.normalize(doc!);
    expect(normalized.publishedAt).toBeUndefined();
    expect(normalized.externalKey).toBe("x");
  });

  it("respuesta no 2xx no produce documentos", async () => {
    const { adapter, ctx } = make(fixture, 500);
    expect(await adapter.fetch(ctx)).toEqual([]);
  });
});
