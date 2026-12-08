// @vitest-environment node
import { describe, expect, it } from "vitest";

import { BaseAdapter } from "@/lib/collectors/base-adapter";
import { computeContentHash, stableStringify, toEpochMs } from "@/lib/collectors/normalizer";
import type { NormalizedDraft, RawDocument } from "@/lib/collectors/types";

const raw = (body: string, url = "https://example.com/x"): RawDocument => ({
  url,
  status: 200,
  headers: {},
  body,
  fetchedAt: 0,
});

/** Adaptador que lee una release de la API de GitHub (JSON). */
class GithubReleaseAdapter extends BaseAdapter {
  protected toNormalized(doc: RawDocument): NormalizedDraft {
    const json = JSON.parse(doc.body) as {
      tag_name: string;
      name: string;
      body: string;
      published_at: string;
      html_url: string;
    };
    const version = json.tag_name.replace(/^v/, "");
    return {
      entityType: "release",
      externalKey: version,
      canonicalUrl: json.html_url,
      title: json.name,
      summary: json.body,
      publishedAt: toEpochMs(json.published_at),
      fields: { version, channel: "cli" },
    };
  }
}

/** Adaptador que lee la misma release desde un ítem RSS (XML). */
class RssReleaseAdapter extends BaseAdapter {
  protected toNormalized(doc: RawDocument): NormalizedDraft {
    const pick = (tag: string) => new RegExp(`<${tag}>([^<]*)</${tag}>`).exec(doc.body)?.[1] ?? "";
    const title = pick("title");
    const version = title.replace(/^v/, "");
    return {
      entityType: "release",
      externalKey: version,
      canonicalUrl: pick("link"),
      title,
      summary: pick("description"),
      publishedAt: toEpochMs(pick("pubDate")),
      // Mismo orden de campos que el adaptador GitHub a propósito para demostrar
      // que el hash depende del contenido, no del origen.
      fields: { version, channel: "cli" },
    };
  }
}

describe("base-adapter + normalizador (F2-02)", () => {
  it("dos adaptadores distintos producen el mismo NormalizedDocument", async () => {
    const github = new GithubReleaseAdapter({
      id: "gh",
      kind: "github_release",
      url: "https://api.github.com/repos/x/y/releases",
    });
    const rss = new RssReleaseAdapter({
      id: "rss",
      kind: "rss",
      url: "https://example.com/feed.xml",
    });

    const fromGithub = await github.normalize(
      raw(
        JSON.stringify({
          tag_name: "v1.2.0",
          name: "v1.2.0",
          body: "Notas de la versión",
          published_at: "2026-12-01T10:00:00.000Z",
          html_url: "https://github.com/x/y/releases/tag/v1.2.0",
        }),
      ),
    );
    const fromRss = await rss.normalize(
      raw(
        `<item><title>v1.2.0</title><link>https://github.com/x/y/releases/tag/v1.2.0</link><description>Notas de la versión</description><pubDate>2026-12-01T10:00:00.000Z</pubDate></item>`,
      ),
    );

    expect(fromGithub).toEqual(fromRss);
    expect(fromGithub.contentHash).toBe(fromRss.contentHash);
    expect(fromGithub.publishedAt).toBe(Date.parse("2026-12-01T10:00:00.000Z"));
  });

  it("normalize es estable: mismo input ⇒ mismo hash", async () => {
    const adapter = new GithubReleaseAdapter({
      id: "gh",
      kind: "github_release",
      url: "https://api.github.com/repos/x/y/releases",
    });
    const body = JSON.stringify({
      tag_name: "v2.0.0",
      name: "v2.0.0",
      body: "",
      published_at: "2026-12-02T00:00:00.000Z",
      html_url: "https://github.com/x/y/releases/tag/v2.0.0",
    });

    const a = await adapter.normalize(raw(body));
    const b = await adapter.normalize(raw(body));
    expect(a.contentHash).toBe(b.contentHash);
    expect(a.contentHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("el hash cambia cuando cambia el contenido", async () => {
    const adapter = new GithubReleaseAdapter({
      id: "gh",
      kind: "github_release",
      url: "https://api.github.com/repos/x/y/releases",
    });
    const base = {
      tag_name: "v3.0.0",
      name: "v3.0.0",
      published_at: "2026-12-03T00:00:00.000Z",
      html_url: "https://github.com/x/y/releases/tag/v3.0.0",
    };
    const a = await adapter.normalize(raw(JSON.stringify({ ...base, body: "A" })));
    const b = await adapter.normalize(raw(JSON.stringify({ ...base, body: "B" })));
    expect(a.contentHash).not.toBe(b.contentHash);
  });

  it("stableStringify ignora el orden de claves", () => {
    expect(stableStringify({ b: 1, a: 2 })).toBe(stableStringify({ a: 2, b: 1 }));
    expect(
      computeContentHash({ entityType: "x", externalKey: "k", title: "t", fields: { b: 1, a: 2 } }),
    ).toBe(
      computeContentHash({ entityType: "x", externalKey: "k", title: "t", fields: { a: 2, b: 1 } }),
    );
  });

  it("toEpochMs normaliza fechas y tolera ausencia", () => {
    expect(toEpochMs("2026-12-01T10:00:00.000Z")).toBe(Date.parse("2026-12-01T10:00:00.000Z"));
    expect(toEpochMs(null)).toBeUndefined();
    expect(toEpochMs("")).toBeUndefined();
    expect(toEpochMs("no-es-fecha")).toBeUndefined();
  });

  it("un ítem sin fecha no rompe la normalización", async () => {
    const rss = new RssReleaseAdapter({
      id: "rss",
      kind: "rss",
      url: "https://example.com/feed.xml",
    });
    const doc = await rss.normalize(raw("<item><title>v9</title><link>https://x/9</link></item>"));
    expect(doc.publishedAt).toBeUndefined();
    expect(doc.externalKey).toBe("9");
  });
});
