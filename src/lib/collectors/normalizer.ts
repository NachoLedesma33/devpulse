import { createHash } from "node:crypto";

import type { NormalizedDocument, NormalizedDraft } from "./types";

/**
 * Normalizador común (F2-02).
 *
 * El hash de contenido debe ser estable: el mismo documento lógico produce
 * siempre el mismo `contentHash`, sin importar el orden de claves ni el origen
 * (GitHub JSON vs RSS). Por eso serializamos canonical (claves ordenadas,
 * `undefined` omitido) antes de hashear.
 */

function canonicalize(value: unknown): unknown {
  if (value instanceof Date) return value.getTime();
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === "object") {
    const source = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(source).sort()) {
      const val = canonicalize(source[key]);
      if (val !== undefined) out[key] = val;
    }
    return out;
  }
  return value;
}

/** JSON canónico: claves ordenadas recursivamente, `undefined` omitido. */
export function stableStringify(value: unknown): string {
  return JSON.stringify(canonicalize(value));
}

/** SHA-256 hex del documento canónico. */
export function computeContentHash(draft: NormalizedDraft): string {
  return createHash("sha256").update(stableStringify(draft)).digest("hex");
}

/** Completa el documento con su hash estable. */
export function withContentHash(draft: NormalizedDraft): NormalizedDocument {
  return { ...(canonicalize(draft) as NormalizedDraft), contentHash: computeContentHash(draft) };
}

/**
 * Convierte fecha (ISO string, epoch ms o Date) a epoch ms UTC.
 * Devuelve `undefined` si falta o es inválida: un ítem sin fecha no rompe.
 */
export function toEpochMs(value: string | number | Date | null | undefined): number | undefined {
  if (value === null || value === undefined || value === "") return undefined;
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isNaN(ms) ? undefined : ms;
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : undefined;
  }
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? undefined : ms;
}
