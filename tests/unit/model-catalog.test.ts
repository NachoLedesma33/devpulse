// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  ModelCatalogAdapter,
  NOT_REPORTED,
  pricePerMillion,
} from "@/lib/collectors/adapters/model-catalog";
import type { FetchContext } from "@/lib/collectors/types";

const URL = "https://openrouter.ai/api/v1/models";

const body = JSON.stringify({
  data: [
    {
      id: "google/gemma-3-27b-it:free",
      name: "Google: Gemma 3 27B (free)",
      description: "Modelo gratuito de prueba.",
      created: 1_700_000_000,
      context_length: 131_072,
      architecture: { modality: "text->text" },
      pricing: { prompt: "0", completion: "0" },
      top_provider: { max_completion_tokens: 8192 },
    },
    {
      id: "anthropic/claude-3.5-sonnet",
      name: "Anthropic: Claude 3.5 Sonnet",
      description: "Modelo de propósito general.",
      created: 1_710_000_000,
      context_length: 200_000,
      architecture: { modality: "text+image->text" },
      pricing: { prompt: "0.000003", completion: "0.000015" },
      top_provider: { max_completion_tokens: 8192 },
    },
    {
      id: "vendor/modelo-sin-datos",
      name: "Vendor: modelo sin datos",
    },
  ],
});

function makeAdapter(payload = body) {
  const adapter = new ModelCatalogAdapter({
    id: "openrouter-models",
    kind: "model_catalog",
    url: URL,
  });
  const ctx: FetchContext = {
    allowlist: ["openrouter.ai"],
    timeoutMs: 10_000,
    maxBytes: 2 * 1024 * 1024,
    userAgent: "DevPulse/1.0",
    now: new Date("2026-12-08T00:00:00.000Z"),
    fetch: async () => ({
      status: 200,
      headers: { "content-type": "application/json" },
      body: payload,
      url: URL,
      truncated: false,
    }),
  };
  return { adapter, ctx };
}

describe("ModelCatalogAdapter (F5-01)", () => {
  it("un documento por modelo, en el orden de la fuente", async () => {
    const { adapter, ctx } = makeAdapter();
    const docs = await adapter.fetch(ctx);
    expect(docs).toHaveLength(3);

    const keys = await Promise.all(
      docs.map(async (doc) => (await adapter.normalize(doc)).externalKey),
    );
    expect(keys).toEqual([
      "google/gemma-3-27b-it:free",
      "anthropic/claude-3.5-sonnet",
      "vendor/modelo-sin-datos",
    ]);
  });

  it("normaliza precio por millón, contexto, proveedor y estado gratis", async () => {
    const { adapter, ctx } = makeAdapter();
    const docs = await adapter.fetch(ctx);

    const free = await adapter.normalize(docs[0]!);
    expect(free.entityType).toBe("model");
    expect(free.canonicalUrl).toBe("https://openrouter.ai/google/gemma-3-27b-it:free");
    expect(free.publishedAt).toBe(1_700_000_000_000);
    expect(free.fields).toMatchObject({
      provider: "google",
      inputPrice: "0.000000",
      outputPrice: "0.000000",
      currency: "USD",
      priceUnit: "USD_per_1M_tokens",
      contextWindow: 131_072,
      freeState: "free",
    });

    const paid = await adapter.normalize(docs[1]!);
    expect(paid.fields).toMatchObject({
      provider: "anthropic",
      inputPrice: "3.000000",
      outputPrice: "15.000000",
      freeState: "paid",
    });
  });

  it("campos faltantes quedan como __not_reported__, nunca en cero", async () => {
    const { adapter, ctx } = makeAdapter();
    const docs = await adapter.fetch(ctx);
    const doc = await adapter.normalize(docs[2]!);

    expect(doc.fields).toMatchObject({
      inputPrice: NOT_REPORTED,
      outputPrice: NOT_REPORTED,
      contextWindow: NOT_REPORTED,
      maxOutput: NOT_REPORTED,
      modality: NOT_REPORTED,
      freeState: "unknown",
    });
  });

  it("pricePerMillion normaliza strings, números e inválidos", () => {
    expect(pricePerMillion("0.000003")).toBe("3.000000");
    expect(pricePerMillion(0)).toBe("0.000000");
    expect(pricePerMillion(null)).toBe(NOT_REPORTED);
    expect(pricePerMillion("no-es-precio")).toBe(NOT_REPORTED);
    expect(pricePerMillion(undefined)).toBe(NOT_REPORTED);
  });

  it("hash estable y determinista entre corridas", async () => {
    const a = makeAdapter();
    const b = makeAdapter();
    const [docA] = await a.adapter.fetch(a.ctx);
    const [docB] = await b.adapter.fetch(b.ctx);
    const normalizedA = await a.adapter.normalize(docA!);
    const normalizedB = await b.adapter.normalize(docB!);
    expect(normalizedA.contentHash).toBe(normalizedB.contentHash);
    expect(normalizedA.contentHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("descarta modelos sin id y respuestas no 2xx", async () => {
    const filtered = makeAdapter(JSON.stringify({ data: [{ name: "sin id" }, { id: "a/b" }] }));
    expect(await filtered.adapter.fetch(filtered.ctx)).toHaveLength(1);

    const denied = makeAdapter();
    const ctx: FetchContext = {
      ...denied.ctx,
      fetch: async () => ({ status: 429, headers: {}, body: "{}", url: URL, truncated: false }),
    };
    expect(await denied.adapter.fetch(ctx)).toEqual([]);
  });
});

function makeOpenCodeAdapter(payload: string, url: string) {
  const adapter = new ModelCatalogAdapter({ id: "opencode-models", kind: "model_catalog", url });
  const ctx: FetchContext = {
    allowlist: ["opencode.ai"],
    timeoutMs: 10_000,
    maxBytes: 2 * 1024 * 1024,
    userAgent: "DevPulse/1.0",
    now: new Date("2026-12-08T00:00:00.000Z"),
    fetch: async () => ({
      status: 200,
      headers: { "content-type": "application/json" },
      body: payload,
      url,
      truncated: false,
    }),
  };
  return { adapter, ctx };
}

describe("ModelCatalogAdapter OpenCode Zen/Go", () => {
  it("Zen: precio por 1M directo, proveedor desde canonical_id, contexto desde limit", async () => {
    const zenUrl = "https://opencode.ai/inference/v1/models";
    const payload = JSON.stringify({
      data: [
        {
          id: "big-pickle",
          name: "Big Pickle",
          type: "chat",
          description: "Modelo gratuito de prueba.",
          family: "big-pickle",
          release_date: "2025-10-17",
          modalities: { input: ["text"], output: ["text"] },
          limit: { context: 200_000, output: 32_000 },
          cost: { text: { input: { price: 0 }, output: { price: 0 } } },
        },
        {
          id: "mimo-v2.6-flash",
          name: "MiMo-V2.6-Flash",
          canonical_id: "xiaomi/mimo-v2.6-flash",
          type: "chat",
          deprecated: true,
          modalities: { input: ["text", "image"], output: ["text"] },
          limit: { context: 131_072, output: 8192 },
          cost: { text: { input: { price: 0.1 }, output: { price: 0.4 } } },
        },
        { id: "sin-datos", name: "Sin datos" },
      ],
    });
    const { adapter, ctx } = makeOpenCodeAdapter(payload, zenUrl);
    const docs = await adapter.fetch(ctx);
    expect(docs).toHaveLength(3);

    const free = await adapter.normalize(docs[0]!);
    expect(free.canonicalUrl).toBe("https://opencode.ai/docs/zen");
    expect(free.publishedAt).toBe(Date.parse("2025-10-17"));
    expect(free.fields).toMatchObject({
      provider: "opencode",
      inputPrice: "0.000000",
      outputPrice: "0.000000",
      freeState: "free",
      contextWindow: 200_000,
      maxOutput: 32_000,
      modality: "text->text",
      catalog: "opencode-zen",
      modelType: "chat",
      deprecated: false,
    });

    const paid = await adapter.normalize(docs[1]!);
    expect(paid.fields).toMatchObject({
      provider: "xiaomi",
      canonicalId: "xiaomi/mimo-v2.6-flash",
      inputPrice: "0.100000",
      outputPrice: "0.400000",
      freeState: "paid",
      modality: "text+image->text",
      deprecated: true,
    });

    const unknown = await adapter.normalize(docs[2]!);
    expect(unknown.fields).toMatchObject({
      inputPrice: NOT_REPORTED,
      outputPrice: NOT_REPORTED,
      contextWindow: NOT_REPORTED,
      freeState: "unknown",
      catalog: "opencode-zen",
    });
  });

  it("Go: catalog opencode-go y canonical de docs Go", async () => {
    const goUrl = "https://opencode.ai/inference/go/v1/models";
    const payload = JSON.stringify({
      data: [
        {
          id: "deepseek-v4.1-flash",
          name: "DeepSeek V4.1 Flash",
          canonical_id: "deepseek/deepseek-v4.1-flash-1017",
          type: "chat",
          modalities: { input: ["text", "image/jpeg"], output: ["text"] },
          limit: { context: 1_000_000, output: 384_000 },
          cost: { text: { input: { price: 0.15 }, output: { price: 0.6 } } },
        },
      ],
    });
    const { adapter, ctx } = makeOpenCodeAdapter(payload, goUrl);
    const [doc] = await adapter.fetch(ctx);
    const normalized = await adapter.normalize(doc!);

    expect(normalized.canonicalUrl).toBe("https://opencode.ai/docs/go");
    expect(normalized.fields).toMatchObject({
      provider: "deepseek",
      inputPrice: "0.150000",
      outputPrice: "0.600000",
      freeState: "paid",
      contextWindow: 1_000_000,
      maxOutput: 384_000,
      modality: "text+image/jpeg->text",
      catalog: "opencode-go",
    });
  });
});
