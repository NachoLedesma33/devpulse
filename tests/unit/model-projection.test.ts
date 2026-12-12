// @vitest-environment node
import { count } from "drizzle-orm";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { ModelCatalogAdapter } from "@/lib/collectors/adapters/model-catalog";
import { persistDocuments } from "@/lib/collectors/ingest";
import type { FetchContext, NormalizedDocument } from "@/lib/collectors/types";
import { createDb, type Db } from "@/lib/db/client";
import { models } from "@/lib/db/schema";
import { seedCatalog } from "@/lib/db/seed";
import { projectionFromSnapshot, projectModels } from "@/lib/models/projection";

const dir = mkdtempSync(join(tmpdir(), "devpulse-models-"));
const url = `file:${join(dir, "test.db")}`;

const T0 = Date.parse("2026-12-08T00:00:00.000Z");

const body = JSON.stringify({
  data: [
    {
      id: "google/gemma-3-27b-it:free",
      name: "Google: Gemma 3 27B (free)",
      context_length: 131_072,
      architecture: { modality: "text->text" },
      pricing: { prompt: "0", completion: "0" },
      top_provider: { max_completion_tokens: 8192 },
    },
    {
      id: "anthropic/claude-3.5-sonnet",
      name: "Anthropic: Claude 3.5 Sonnet",
      context_length: 200_000,
      pricing: { prompt: "0.000003", completion: "0.000015" },
    },
  ],
});

const adapter = new ModelCatalogAdapter({
  id: "openrouter-models",
  kind: "model_catalog",
  url: "https://openrouter.ai/api/v1/models",
});

function makeCtx(): FetchContext {
  return {
    allowlist: ["openrouter.ai"],
    timeoutMs: 10_000,
    maxBytes: 2 * 1024 * 1024,
    userAgent: "DevPulse/1.0",
    now: new Date(T0),
    fetch: async () => ({
      status: 200,
      headers: { "content-type": "application/json" },
      body,
      url: "https://openrouter.ai/api/v1/models",
      truncated: false,
    }),
  };
}

async function catalogDocs(): Promise<NormalizedDocument[]> {
  const raws = await adapter.fetch(makeCtx());
  return Promise.all(raws.map((raw) => adapter.normalize(raw)));
}

describe("proyección de models (F5-01)", () => {
  let db: Db;
  let client: ReturnType<typeof createDb>["client"];

  beforeAll(async () => {
    const created = createDb(url);
    db = created.db;
    client = created.client;
    await migrate(db, { migrationsFolder: "./drizzle" });
    await seedCatalog(db);
    await persistDocuments({
      db,
      sourceId: "openrouter-models",
      platformId: "openrouter",
      now: T0,
      docs: await catalogDocs(),
    });
  });

  afterAll(() => {
    client.close();
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // Windows puede retener el handle de libSQL; el SO limpia el temp.
    }
  });

  it("projectionFromSnapshot mapea precios, contexto y sentinelas", () => {
    const projection = projectionFromSnapshot({
      title: "Google: Gemma 3 27B (free)",
      fields: {
        provider: "google",
        inputPrice: "0.000000",
        outputPrice: "0.000000",
        currency: "USD",
        priceUnit: "USD_per_1M_tokens",
        contextWindow: 131_072,
        maxOutput: 8192,
        modality: "text->text",
        freeState: "free",
        deprecated: true,
        catalog: "opencode-go",
        modelType: "chat",
        releaseDate: "2026-10-17",
      },
    });
    expect(projection).toMatchObject({
      name: "Google: Gemma 3 27B (free)",
      provider: "google",
      inputPrice: "0.000000",
      outputPrice: "0.000000",
      currency: "USD",
      contextWindow: 131_072,
      freeState: "free",
      availability: "available",
    });
    expect(projection.capabilities).toMatchObject({
      maxOutput: 8192,
      modality: "text->text",
      priceUnit: "USD_per_1M_tokens",
      deprecated: true,
      catalog: "opencode-go",
      modelType: "chat",
      releaseDate: "2026-10-17",
    });

    const unknown = projectionFromSnapshot({
      title: "Sin datos",
      fields: { inputPrice: "__not_reported__", contextWindow: "__not_reported__" },
    });
    expect(unknown.inputPrice).toBeNull();
    expect(unknown.contextWindow).toBeNull();
    expect(unknown.freeState).toBe("unknown");
  });

  it("proyecta las filas del catálogo y es idempotente", async () => {
    const first = await projectModels(db, { platformId: "openrouter", now: new Date(T0) });
    expect(first.projected).toBe(2);

    const second = await projectModels(db, {
      platformId: "openrouter",
      now: new Date(T0 + 60_000),
    });
    expect(second.projected).toBe(2);

    const [total] = await db.select({ n: count() }).from(models);
    expect(total?.n).toBe(2);

    const rows = await db.select().from(models);
    const free = rows.find((row) => row.provider === "google");
    expect(free).toMatchObject({
      freeState: "free",
      inputPrice: "0.000000",
      currency: "USD",
      contextWindow: 131_072,
      availability: "available",
    });

    const paid = rows.find((row) => row.provider === "anthropic");
    expect(paid?.inputPrice).toBe("3.000000");
    expect(paid?.outputPrice).toBe("15.000000");
    expect(paid?.freeState).toBe("paid");
    expect(paid?.lastUpdatedAt.getTime()).toBe(T0 + 60_000);
  });
});
