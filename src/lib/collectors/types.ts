import type { SourceKind } from "@/lib/db/schema";

import type { HttpResult } from "./http";

/** Cliente HTTP del core ya configurado (SSRF guard aplicado). */
export type HttpFetcher = (url: string) => Promise<HttpResult>;

/**
 * Contexto de recolección (SDD §5.1). El adaptador **no** hace HTTP directo:
 * usa `fetch`, que aplica allowlist, timeout, tope de bytes y redirects.
 */
export interface FetchContext {
  allowlist: readonly string[];
  timeoutMs: number;
  maxBytes: number;
  userAgent: string;
  now: Date;
  fetch: HttpFetcher;
}

/** Documento crudo tal como lo devuelve el origen (un ítem). */
export interface RawDocument {
  url: string;
  status: number;
  headers: Record<string, string>;
  body: string;
  fetchedAt: number;
}

/** Documento normalizado antes de calcular el hash. */
export interface NormalizedDraft {
  entityType: string;
  externalKey: string;
  canonicalUrl?: string | undefined;
  title: string;
  summary?: string | undefined;
  publishedAt?: number | undefined;
  fields: Record<string, unknown>;
}

/** Documento normalizado con `contentHash` estable (SHA-256 hex). */
export interface NormalizedDocument extends NormalizedDraft {
  contentHash: string;
}

/** Contrato completo de adaptador (SDD §5.1). */
export interface SourceAdapter {
  readonly id: string;
  readonly kind: SourceKind;
  validate(): Promise<boolean>;
  fetch(ctx: FetchContext): Promise<RawDocument[]>;
  normalize(doc: RawDocument): Promise<NormalizedDocument>;
}
