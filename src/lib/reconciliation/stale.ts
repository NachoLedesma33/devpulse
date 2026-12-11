import { eq } from "drizzle-orm";

import type { Db } from "@/lib/db/client";
import { sources, type Source } from "@/lib/db/schema";

/**
 * Reconciliación de fuentes (F8-06).
 *
 * Detecta fuentes habilitadas cuyo `last_success_at` está viejo (o ausente) y
 * lo avisa. La detección es una lectura pura de la DB al momento de consultar:
 * no depende de que ningún cron haya corrido — si la recolección se detuvo,
 * la próxima lectura (UI `/sources` o `npm run db:reconcile`) ya lo muestra.
 *
 * Umbral: `max(4 × intervalo de la fuente, 2 h)`. El piso de 2 h tolera las
 * demoras de GitHub Actions en horas pico (ADR-003) sin generar falsas
 * alarmas cada 30 min; el múltiplo escala si una fuente cambia su intervalo.
 */

export const STALE_INTERVAL_MULTIPLIER = 4;
export const STALE_MIN_MS = 2 * 60 * 60 * 1000;

export type StaleReason = "ok" | "never" | "stale" | "disabled";

export interface SourceStaleness {
  sourceId: string;
  stale: boolean;
  reason: StaleReason;
  lastSuccessAt: Date | null;
  lastStatus: string | null;
  ageMs: number | null;
  thresholdMs: number;
}

export function staleThresholdMs(intervalMinutes: number): number {
  const intervalMs = Math.max(0, intervalMinutes) * 60_000;
  return Math.max(STALE_MIN_MS, STALE_INTERVAL_MULTIPLIER * intervalMs);
}

export function evaluateSourceStaleness(
  source: Pick<Source, "id" | "enabled" | "intervalMinutes" | "lastSuccessAt" | "lastStatus">,
  nowMs: number,
): SourceStaleness {
  const thresholdMs = staleThresholdMs(source.intervalMinutes);
  const base = {
    sourceId: source.id,
    lastSuccessAt: source.lastSuccessAt,
    lastStatus: source.lastStatus,
    thresholdMs,
  };

  if (!source.enabled) {
    return { ...base, stale: false, reason: "disabled", ageMs: null };
  }
  if (!source.lastSuccessAt) {
    return { ...base, stale: true, reason: "never", ageMs: null };
  }

  const ageMs = Math.max(0, nowMs - source.lastSuccessAt.getTime());
  return ageMs > thresholdMs
    ? { ...base, stale: true, reason: "stale", ageMs }
    : { ...base, stale: false, reason: "ok", ageMs };
}

export interface ReconcileResult {
  checkedAt: Date;
  totalEnabled: number;
  stale: SourceStaleness[];
}

/** Evalúa las fuentes habilitadas en `nowMs` y devuelve solo las vencidas (sin registro primero). */
export async function reconcileSources(
  db: Db,
  nowMs: number = Date.now(),
): Promise<ReconcileResult> {
  const rows = await db.select().from(sources).where(eq(sources.enabled, true));
  const stale = rows
    .map((row) => evaluateSourceStaleness(row, nowMs))
    .filter((evaluation) => evaluation.stale)
    .sort((a, b) => (b.ageMs ?? Infinity) - (a.ageMs ?? Infinity));
  return { checkedAt: new Date(nowMs), totalEnabled: rows.length, stale };
}
