import { createHash } from "node:crypto";

import { stableStringify } from "@/lib/collectors/normalizer";
import type { NormalizedDocument } from "@/lib/collectors/types";
import type { ChangeType, Severity } from "@/lib/db/schema";

/**
 * Change Detection Engine (SDD §6, F3).
 *
 * Comparación determinista campo a campo de dos snapshots de la MISMA entidad.
 * - El hash global detecta cambios no modelados (incluye campos no tipados).
 * - Los campos volátiles (timestamps de fetch/observación) se excluyen.
 * - Sentinels (`__unknown__`, …) se comparan literales: nunca se coercionan a 0/null.
 * - `dedupe_key = sha256(entity | change_type | previous_hash | new_hash)`.
 */

/** Centinelas explícitos (SDD §6.1): nunca se sustituyen por null/0/"". */
export const SENTINELS = [
  "__unknown__",
  "__not_reported__",
  "__not_applicable__",
  "free",
  "unlimited",
  "restricted",
] as const;

/** Campos que cambian en cada fetch y no representan cambio de contenido. */
const VOLATILE_FIELDS = new Set([
  "fetchedAt",
  "capturedAt",
  "lastSeenAt",
  "firstSeenAt",
  "observedAt",
]);

export interface FieldChange {
  from: unknown;
  to: unknown;
}

export interface ChangeDraft {
  changeType: ChangeType;
  severity: Severity;
  changedFields: Record<string, FieldChange>;
  summary: string;
  evidenceUrl: string | null;
  dedupeKey: string;
}

export interface DetectionInput {
  entityId: string;
  current: NormalizedDocument | null;
  previous: NormalizedDocument | null;
  previousHash: string | null;
  newHash: string | null;
  /** Eventos de ciclo de vida fuera del diff por campo. */
  lifecycle?: "removed" | "restored" | undefined;
  /** URL de evidencia; si falta se usa el `canonicalUrl` del snapshot. */
  evidenceUrl?: string | null | undefined;
}

function eq(a: unknown, b: unknown): boolean {
  return stableStringify(a ?? null) === stableStringify(b ?? null);
}

/** Diff tipado campo a campo entre dos snapshots de la misma entidad. */
export function diffFields(
  previous: NormalizedDocument,
  current: NormalizedDocument,
): Record<string, FieldChange> {
  const changes: Record<string, FieldChange> = {};
  const prevFields = previous.fields ?? {};
  const nextFields = current.fields ?? {};
  const keys = new Set([...Object.keys(prevFields), ...Object.keys(nextFields)]);

  for (const key of keys) {
    if (VOLATILE_FIELDS.has(key)) continue;
    const from = prevFields[key];
    const to = nextFields[key];
    if (!eq(from, to)) changes[`fields.${key}`] = { from: from ?? null, to: to ?? null };
  }

  for (const key of ["title", "summary", "canonicalUrl", "publishedAt"] as const) {
    const from = previous[key];
    const to = current[key];
    if (!eq(from, to)) changes[key] = { from: from ?? null, to: to ?? null };
  }

  return changes;
}

function hasKey(changed: Record<string, FieldChange>, re: RegExp): string | undefined {
  return Object.keys(changed).find((k) => re.test(k));
}

function classify(
  changed: Record<string, FieldChange>,
  previous: NormalizedDocument,
  current: NormalizedDocument,
): ChangeType {
  if (hasKey(changed, /security|advisory|cve/i)) return "SECURITY_ADVISORY";
  if (hasKey(changed, /price|pricing|cost|inputPrice|outputPrice/i)) return "PRICE_CHANGED";
  if (hasKey(changed, /limit|contextWindow|maxTokens|rateLimit|quota/i)) return "LIMIT_CHANGED";
  if (hasKey(changed, /availability|available|status|retired/i)) return "AVAILABILITY_CHANGED";

  const promotionKey = hasKey(changed, /promotion|endsAt|ends_at/i);
  if (promotionKey) {
    const { from, to } = changed[promotionKey] ?? { from: null, to: null };
    const toStr = String(to ?? "").toLowerCase();
    if (/\b(ended|expired|cancelled)\b/.test(toStr)) return "PROMOTION_ENDED";
    const fromStr = String(from ?? "").toLowerCase();
    if (/upcoming|unknown|none/.test(fromStr) || from == null) return "PROMOTION_STARTED";
    return "PROMOTION_EXTENDED";
  }

  const featuresKey = hasKey(changed, /features|capabilities/i);
  if (featuresKey) {
    const prev = Array.isArray(previous.fields?.[featuresKey.replace(/^fields\./, "")] as unknown[])
      ? (previous.fields[featuresKey.replace(/^fields\./, "")] as unknown[])
      : [];
    const next = Array.isArray(current.fields?.[featuresKey.replace(/^fields\./, "")] as unknown[])
      ? (current.fields[featuresKey.replace(/^fields\./, "")] as unknown[])
      : [];
    return next.length >= prev.length ? "FEATURE_ADDED" : "FEATURE_REMOVED";
  }

  if (hasKey(changed, /\bversion\b/i)) return "VERSION_RELEASED";
  return "UPDATED";
}

const SEVERITY_TABLE: Record<ChangeType, Severity> = {
  CREATED: "info",
  UPDATED: "info",
  REMOVED: "high",
  RESTORED: "medium",
  PRICE_CHANGED: "high",
  LIMIT_CHANGED: "medium",
  AVAILABILITY_CHANGED: "high",
  PROMOTION_STARTED: "low",
  PROMOTION_EXTENDED: "low",
  PROMOTION_ENDED: "medium",
  VERSION_RELEASED: "medium",
  FEATURE_ADDED: "low",
  FEATURE_REMOVED: "medium",
  SECURITY_ADVISORY: "critical",
};

/** Severidad base por regla (F3-07). */
export function severityFor(changeType: ChangeType): Severity {
  return SEVERITY_TABLE[changeType];
}

/** `dedupe_key = sha256(entity_id | change_type | previous_hash | new_hash)` (SDD §6.2). */
export function dedupeKey(
  entityId: string,
  changeType: ChangeType,
  previousHash: string | null,
  newHash: string | null,
): string {
  return createHash("sha256")
    .update(`${entityId}|${changeType}|${previousHash ?? ""}|${newHash ?? ""}`)
    .digest("hex");
}

function buildSummary(changeType: ChangeType, changed: Record<string, FieldChange>): string {
  const fields = Object.keys(changed);
  if (fields.length === 0) return changeType === "CREATED" ? "Nueva entidad" : changeType;
  return `${changeType}: ${fields.join(", ")}`;
}

function makeDraft(
  input: DetectionInput,
  changeType: ChangeType,
  changed: Record<string, FieldChange>,
): ChangeDraft {
  const evidenceUrl =
    input.evidenceUrl ?? input.current?.canonicalUrl ?? input.previous?.canonicalUrl ?? null;
  return {
    changeType,
    severity: severityFor(changeType),
    changedFields: changed,
    summary: buildSummary(changeType, changed),
    evidenceUrl,
    dedupeKey: dedupeKey(input.entityId, changeType, input.previousHash, input.newHash),
  };
}

/**
 * Detecta el cambio entre dos snapshots. Devuelve `null` si no hay cambio real
 * (mismo hash y mismos campos). Tipo no reconocido ⇒ `UPDATED` con `changed_fields`
 * (F3-03), incluyendo el hash cuando cambió un campo no modelado.
 */
export function detectChange(input: DetectionInput): ChangeDraft | null {
  const { previous, current, lifecycle } = input;

  if (lifecycle === "removed") return makeDraft(input, "REMOVED", {});
  if (lifecycle === "restored") return makeDraft(input, "RESTORED", {});

  if (!previous) {
    return current ? makeDraft(input, "CREATED", {}) : null;
  }
  if (!current) return null;

  const changed = diffFields(previous, current);
  const hashChanged = (input.previousHash ?? null) !== (input.newHash ?? null);
  if (Object.keys(changed).length === 0 && !hashChanged) return null;

  if (Object.keys(changed).length === 0) {
    // El hash global cambió sin diff tipado (campo no modelado): UPDATED + evidencia.
    return makeDraft(input, "UPDATED", {
      contentHash: { from: input.previousHash ?? null, to: input.newHash ?? null },
    });
  }

  return makeDraft(input, classify(changed, previous, current), changed);
}
