import { BaseAdapter, type AdapterConfig } from "../base-adapter";
import { toEpochMs } from "../normalizer";
import type { FetchContext, NormalizedDraft, RawDocument } from "../types";

/** Allowlist del cliente HTTP del core para catálogos de modelos. */
export const OPENROUTER_ALLOWLIST = ["openrouter.ai"] as const;

/** Sentinela para datos que la fuente no publica (SDD §6.1). */
export const NOT_REPORTED = "__not_reported__";

/** Unidad de precio normalizada: USD por millón de tokens. */
export const PRICE_UNIT = "USD_per_1M_tokens";

interface OpenRouterModel {
  id?: string;
  name?: string;
  description?: string | null;
  created?: number | null;
  context_length?: number | null;
  architecture?: { modality?: string | null } | null;
  pricing?: Record<string, string | null | undefined> | null;
  top_provider?: { max_completion_tokens?: number | null } | null;
}

/**
 * Precio por token como string (p. ej. `"0.000003"`) ⇒ USD por millón
 * (`"3.000000"`). Un valor ausente o inválido queda como sentinela: nunca se
 * coercionar a 0, porque "gratis" y "no informado" no son lo mismo.
 */
export function pricePerMillion(value: unknown): string {
  if (typeof value === "number" && Number.isFinite(value)) {
    return (value * 1_000_000).toFixed(6);
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return (parsed * 1_000_000).toFixed(6);
  }
  return NOT_REPORTED;
}

function countField(value: unknown): number | string {
  return typeof value === "number" && Number.isFinite(value) ? value : NOT_REPORTED;
}

/**
 * Adaptador de catálogo de modelos (F5-01).
 *
 * OpenRouter publica `data[]` con un objeto por modelo. Cada modelo es un
 * `RawDocument` (una entidad/snapshot por modelo) y el diff campo a campo
 * alimenta `PRICE_CHANGED` / `LIMIT_CHANGED` sin lógica extra.
 */
export class ModelCatalogAdapter extends BaseAdapter {
  private readonly entityType: string;

  constructor(config: AdapterConfig & { entityType?: string }) {
    super(config);
    this.entityType = config.entityType ?? "model";
  }

  override async fetch(ctx: FetchContext): Promise<RawDocument[]> {
    const res = await ctx.fetch(this.url);
    if (res.status < 200 || res.status >= 300) {
      return [];
    }

    const parsed = JSON.parse(res.body) as unknown;
    const data = (parsed as { data?: unknown })?.data;
    const items = Array.isArray(data) ? data : [];
    const fetchedAt = ctx.now.getTime();

    return items
      .filter((item): item is OpenRouterModel => {
        const id = (item as OpenRouterModel | null)?.id;
        return typeof id === "string" && id.trim().length > 0;
      })
      .map((model) => ({
        url: res.url,
        status: res.status,
        headers: res.headers,
        body: JSON.stringify(model),
        fetchedAt,
      }));
  }

  protected toNormalized(doc: RawDocument): NormalizedDraft {
    const model = JSON.parse(doc.body) as OpenRouterModel;
    const id = (model.id ?? "").trim();
    const provider = id.includes("/") ? (id.split("/")[0] ?? "unknown") : "unknown";

    const inputPrice = pricePerMillion(model.pricing?.prompt);
    const outputPrice = pricePerMillion(model.pricing?.completion);
    const pricesKnown = inputPrice !== NOT_REPORTED && outputPrice !== NOT_REPORTED;
    const freeState = !pricesKnown
      ? "unknown"
      : inputPrice === "0.000000" && outputPrice === "0.000000"
        ? "free"
        : "paid";

    const created = typeof model.created === "number" ? toEpochMs(model.created * 1000) : undefined;

    return {
      entityType: this.entityType,
      externalKey: id,
      canonicalUrl: `https://openrouter.ai/${id}`,
      title: (model.name ?? "").trim() || id,
      summary: (model.description ?? "").trim().slice(0, 280) || undefined,
      publishedAt: created,
      fields: {
        modelId: id,
        provider,
        inputPrice,
        outputPrice,
        priceUnit: PRICE_UNIT,
        currency: "USD",
        contextWindow: countField(model.context_length),
        maxOutput: countField(model.top_provider?.max_completion_tokens),
        modality: model.architecture?.modality?.trim() || NOT_REPORTED,
        freeState,
      },
    };
  }
}
