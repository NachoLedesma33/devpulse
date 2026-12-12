import { BaseAdapter, type AdapterConfig } from "../base-adapter";
import { toEpochMs } from "../normalizer";
import type { FetchContext, NormalizedDraft, RawDocument } from "../types";

/** Allowlist del cliente HTTP del core para catálogos de modelos. */
export const OPENROUTER_ALLOWLIST = ["openrouter.ai"] as const;
export const OPENCODE_ALLOWLIST = ["opencode.ai"] as const;
export const MODEL_CATALOG_ALLOWLIST = [...OPENROUTER_ALLOWLIST, ...OPENCODE_ALLOWLIST] as const;

/** Sentinela para datos que la fuente no publica (SDD §6.1). */
export const NOT_REPORTED = "__not_reported__";

/** Unidad de precio normalizada: USD por millón de tokens. */
export const PRICE_UNIT = "USD_per_1M_tokens";

interface PriceExpr {
  price?: number | string | null;
}

interface CatalogModel {
  id?: string;
  name?: string;
  description?: string | null;
  created?: number | null;
  context_length?: number | null;
  architecture?: { modality?: string | null } | null;
  pricing?: Record<string, string | null | undefined> | null;
  top_provider?: { max_completion_tokens?: number | null } | null;
  // OpenCode Zen/Go (`/inference/v1/models`, `/inference/go/v1/models`):
  // precios ya expresados por 1M de tokens en `cost.text.*.price`.
  canonical_id?: string | null;
  type?: string | null;
  family?: string | null;
  release_date?: string | null;
  last_updated?: string | null;
  deprecated?: boolean | null;
  modalities?: { input?: string[] | null; output?: string[] | null } | null;
  limit?: { context?: number | null; output?: number | null } | null;
  cost?: {
    text?: { input?: PriceExpr | number | null; output?: PriceExpr | number | null } | null;
    input?: PriceExpr | number | null;
    output?: PriceExpr | number | null;
  } | null;
}

function formatPrice(value: unknown, factor: number): string {
  if (typeof value === "number" && Number.isFinite(value)) {
    return (value * factor).toFixed(6);
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return (parsed * factor).toFixed(6);
  }
  return NOT_REPORTED;
}

/**
 * Precio por token como string (p. ej. `"0.000003"`) ⇒ USD por millón
 * (`"3.000000"`). Un valor ausente o inválido queda como sentinela: nunca se
 * coercionar a 0, porque "gratis" y "no informado" no son lo mismo.
 */
export function pricePerMillion(value: unknown): string {
  return formatPrice(value, 1_000_000);
}

/** Precio que la fuente ya expresa por 1M de tokens (OpenCode): no se multiplica. */
export function priceDirectPerMillion(value: unknown): string {
  const raw = typeof value === "object" && value !== null ? (value as PriceExpr).price : value;
  return formatPrice(raw, 1);
}

function directCostPrice(
  side: PriceExpr | number | null | undefined,
  fallback: PriceExpr | number | null | undefined,
): string {
  const direct = priceDirectPerMillion(side);
  return direct !== NOT_REPORTED ? direct : priceDirectPerMillion(fallback);
}

function countField(value: unknown): number | string {
  return typeof value === "number" && Number.isFinite(value) ? value : NOT_REPORTED;
}

/**
 * Adaptador de catálogo de modelos (F5-01).
 *
 * OpenRouter y OpenCode Zen/Go publican `data[]` con un objeto por modelo.
 * Cada modelo es un `RawDocument` (una entidad/snapshot por modelo) y el diff
 * campo a campo alimenta `PRICE_CHANGED` / `LIMIT_CHANGED` sin lógica extra.
 * OpenRouter cotiza por token; OpenCode ya cotiza por 1M de tokens.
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
      .filter((item): item is CatalogModel => {
        const id = (item as CatalogModel | null)?.id;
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
    const model = JSON.parse(doc.body) as CatalogModel;
    const id = (model.id ?? "").trim();
    const isOpenCode =
      this.url.includes("opencode.ai") ||
      model.cost !== undefined ||
      model.limit !== undefined ||
      model.canonical_id !== undefined;
    const canonicalId = (model.canonical_id ?? "").trim();
    const providerSource = canonicalId || id;
    const provider = providerSource.includes("/")
      ? (providerSource.split("/")[0] ?? "unknown")
      : isOpenCode
        ? "opencode"
        : "unknown";

    const hasPricing =
      model.pricing?.prompt !== undefined || model.pricing?.completion !== undefined;
    const inputPrice = hasPricing
      ? pricePerMillion(model.pricing?.prompt)
      : directCostPrice(model.cost?.text?.input, model.cost?.input);
    const outputPrice = hasPricing
      ? pricePerMillion(model.pricing?.completion)
      : directCostPrice(model.cost?.text?.output, model.cost?.output);
    const pricesKnown = inputPrice !== NOT_REPORTED && outputPrice !== NOT_REPORTED;
    const freeState = !pricesKnown
      ? "unknown"
      : inputPrice === "0.000000" && outputPrice === "0.000000"
        ? "free"
        : "paid";

    const releaseTime = model.release_date ? Date.parse(model.release_date) : Number.NaN;
    const created =
      typeof model.created === "number"
        ? toEpochMs(model.created * 1000)
        : Number.isFinite(releaseTime)
          ? releaseTime
          : undefined;
    const publishedAt = Number.isFinite(releaseTime) ? releaseTime : created;

    const modalityInputs = model.modalities?.input?.filter(Boolean) ?? [];
    const modalityOutputs = model.modalities?.output?.filter(Boolean) ?? [];
    const modality =
      model.architecture?.modality?.trim() ||
      (modalityInputs.length > 0 && modalityOutputs.length > 0
        ? `${modalityInputs.join("+")}->${modalityOutputs.join("+")}`
        : NOT_REPORTED);

    return {
      entityType: this.entityType,
      externalKey: id,
      canonicalUrl: isOpenCode
        ? this.url.includes("/go/")
          ? "https://opencode.ai/docs/go"
          : "https://opencode.ai/docs/zen"
        : `https://openrouter.ai/${id}`,
      title: (model.name ?? "").trim() || id,
      summary: (model.description ?? "").trim().slice(0, 280) || undefined,
      publishedAt,
      fields: {
        modelId: id,
        provider,
        inputPrice,
        outputPrice,
        priceUnit: PRICE_UNIT,
        currency: "USD",
        contextWindow: countField(model.context_length ?? model.limit?.context),
        maxOutput: countField(model.limit?.output ?? model.top_provider?.max_completion_tokens),
        modality,
        freeState,
        ...(isOpenCode
          ? {
              catalog: this.url.includes("/go/") ? "opencode-go" : "opencode-zen",
              modelType: model.type?.trim() || NOT_REPORTED,
              canonicalId: canonicalId || NOT_REPORTED,
              family: model.family?.trim() || NOT_REPORTED,
              releaseDate: model.release_date?.trim() || NOT_REPORTED,
              lastUpdated: model.last_updated?.trim() || NOT_REPORTED,
              deprecated: model.deprecated === true,
            }
          : {}),
      },
    };
  }
}
