import type { SourceKind } from "@/lib/db/schema";

import { withContentHash } from "./normalizer";
import type {
  FetchContext,
  NormalizedDocument,
  NormalizedDraft,
  RawDocument,
  SourceAdapter,
} from "./types";

export interface AdapterConfig {
  id: string;
  kind: SourceKind;
  url: string;
}

/**
 * Base de adaptador (SDD §5.1).
 *
 * Implementa el flujo común: `fetch` usa el cliente HTTP del core (nunca HTTP
 * directo) y `normalize` delega el mapeo de campos a `toNormalized` y añade el
 * `contentHash` estable. Los adaptadores concretos solo declaran cómo mapear
 * su formato a `NormalizedDraft`.
 */
export abstract class BaseAdapter implements SourceAdapter {
  readonly id: string;
  readonly kind: SourceKind;
  protected readonly url: string;

  constructor(config: AdapterConfig) {
    this.id = config.id;
    this.kind = config.kind;
    this.url = config.url;
  }

  /** Por defecto, un adaptador bien configurado es válido. Sobrescribible. */
  async validate(): Promise<boolean> {
    return true;
  }

  /**
   * Trae el cuerpo del origen como un único `RawDocument`. Los adaptadores que
   * devuelven varios ítems por respuesta (JSON array) sobrescriben este método.
   */
  async fetch(ctx: FetchContext): Promise<RawDocument[]> {
    const res = await ctx.fetch(this.url);
    return [
      {
        url: res.url,
        status: res.status,
        headers: res.headers,
        body: res.body,
        fetchedAt: ctx.now.getTime(),
      },
    ];
  }

  async normalize(doc: RawDocument): Promise<NormalizedDocument> {
    const draft = await this.toNormalized(doc);
    return withContentHash(draft);
  }

  /** Mapea un `RawDocument` a campos comunes. Obligatorio en cada adaptador. */
  protected abstract toNormalized(doc: RawDocument): Promise<NormalizedDraft> | NormalizedDraft;
}
