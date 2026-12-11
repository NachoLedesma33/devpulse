// @vitest-environment node
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { GithubReleaseAdapter } from "@/lib/collectors/adapters/github-release";
import type { FetchContext } from "@/lib/collectors/types";

const fixture = readFileSync("tests/fixtures/github-releases.json", "utf8");
const URL = "https://api.github.com/repos/sst/opencode/releases";

const makeAdapter = (body = fixture) => {
  const adapter = new GithubReleaseAdapter({
    id: "opencode-releases",
    kind: "github_release",
    url: URL,
  });
  const ctx: FetchContext = {
    allowlist: ["api.github.com"],
    timeoutMs: 10_000,
    maxBytes: 2 * 1024 * 1024,
    userAgent: "DevPulse/1.0",
    now: new Date("2026-12-08T00:00:00.000Z"),
    fetch: async () => ({
      status: 200,
      headers: { "content-type": "application/json" },
      body,
      url: URL,
      truncated: false,
    }),
  };
  return { adapter, ctx };
};

describe("GithubReleaseAdapter (F2-03)", () => {
  it("parsea cada release como un documento, conservando el orden", async () => {
    const { adapter, ctx } = makeAdapter();
    const docs = await adapter.fetch(ctx);
    expect(docs).toHaveLength(2);
    expect(docs[0]?.url).toBe(URL);

    const keys = await Promise.all(
      docs.map(async (doc) => (await adapter.normalize(doc)).externalKey),
    );
    expect(keys).toEqual(["2.4.5", "2.4.4"]);
  });

  it("normaliza campos equivalentes (versión, fecha UTC, url, canal)", async () => {
    const { adapter, ctx } = makeAdapter();
    const [first] = await adapter.fetch(ctx);
    const doc = await adapter.normalize(first!);

    expect(doc.entityType).toBe("release");
    expect(doc.externalKey).toBe("2.4.5");
    expect(doc.title).toBe("v2.4.5");
    expect(doc.canonicalUrl).toBe("https://github.com/anomalyco/opencode/releases/tag/v2.4.5");
    expect(doc.publishedAt).toBe(Date.parse("2026-12-04T23:55:08Z"));
    expect(doc.fields).toMatchObject({
      version: "2.4.5",
      channel: "cli",
      prerelease: false,
      draft: false,
    });
  });

  it("normalize es estable: mismo input ⇒ mismo hash", async () => {
    const { adapter, ctx } = makeAdapter();
    const [first] = await adapter.fetch(ctx);
    const a = await adapter.normalize(first!);
    const b = await adapter.normalize(first!);
    expect(a.contentHash).toBe(b.contentHash);
    expect(a.contentHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("parseo determinista: dos corridas producen los mismos hashes", async () => {
    const runA = makeAdapter();
    const runB = makeAdapter();
    const docsA = await runA.adapter.fetch(runA.ctx);
    const docsB = await runB.adapter.fetch(runB.ctx);
    const hashesA = await Promise.all(
      docsA.map(async (d) => (await runA.adapter.normalize(d)).contentHash),
    );
    const hashesB = await Promise.all(
      docsB.map(async (d) => (await runB.adapter.normalize(d)).contentHash),
    );
    expect(hashesA).toEqual(hashesB);
  });

  it("descarta entradas sin tag_name", async () => {
    const body = JSON.stringify([
      { tag_name: "v1.0.0", name: "v1.0.0", published_at: "2026-01-01T00:00:00Z" },
      { name: "sin tag" },
    ]);
    const { adapter, ctx } = makeAdapter(body);
    const docs = await adapter.fetch(ctx);
    expect(docs).toHaveLength(1);
    expect((await adapter.normalize(docs[0]!)).externalKey).toBe("1.0.0");
  });

  it("tags con prefijo de canal (`rust-v0.177.1`, Codex) normalizan a solo el número", async () => {
    const body = JSON.stringify([
      {
        tag_name: "rust-v0.177.1",
        name: "0.177.1",
        published_at: "2026-12-11T05:52:49Z",
        html_url: "https://github.com/openai/codex/releases/tag/rust-v0.177.1",
      },
    ]);
    const { adapter, ctx } = makeAdapter(body);
    const docs = await adapter.fetch(ctx);
    const doc = await adapter.normalize(docs[0]!);
    expect(doc.externalKey).toBe("0.177.1");
    expect(doc.fields).toMatchObject({ version: "0.177.1" });
  });

  it("respuesta no 2xx no produce documentos", async () => {
    const adapter = new GithubReleaseAdapter({
      id: "opencode-releases",
      kind: "github_release",
      url: URL,
    });
    const ctx: FetchContext = {
      allowlist: ["api.github.com"],
      timeoutMs: 10_000,
      maxBytes: 1024,
      userAgent: "DevPulse/1.0",
      now: new Date(),
      fetch: async () => ({
        status: 403,
        headers: {},
        body: '{"message":"rate limited"}',
        url: URL,
        truncated: false,
      }),
    };
    expect(await adapter.fetch(ctx)).toEqual([]);
  });

  it("respuesta truncada por maxBytes ⇒ error visible, no parseo de JSON parcial", async () => {
    const adapter = new GithubReleaseAdapter({
      id: "codex-releases",
      kind: "github_release",
      url: URL,
    });
    const ctx: FetchContext = {
      allowlist: ["api.github.com"],
      timeoutMs: 10_000,
      maxBytes: 1024,
      userAgent: "DevPulse/1.0",
      now: new Date(),
      fetch: async () => ({
        status: 200,
        headers: {},
        body: '[{"tag_name": "rust-v0.177.1", "assets": [',
        url: URL,
        truncated: true,
      }),
    };
    await expect(adapter.fetch(ctx)).rejects.toThrow(/truncada/);
  });
});
