import type { Db } from "@/lib/db/client";
import type { NotificationSettings } from "@/lib/db/settings";
import { searchChanges } from "@/lib/db/repositories";
import { SEVERITIES } from "@/lib/db/schema";

import { buildSummaryReport, type Severity, type SummaryItem, type SummaryReport } from "./summary";

/**
 * Reporte de resumen desde datos reales (F7-07).
 *
 * - Período calendario en America/Argentina/Cordoba (UTC−3 fijo, sin horario
 *   de verano desde 2009): diario = desde hoy 00:00; semanal/off = desde el
 *   lunes 00:00 hasta ahora.
 * - Ítems = cambios detectados en el período, mapeados a SummaryItem y
 *   filtrados por plataformas del setting (vacío = todas); severidad mínima,
 *   máximo y deduplicación los aplica `buildSummaryReport` (F7-03/F7-04).
 */

const CORDOBA_OFFSET_MS = -3 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function cordobaStartOfDayMs(nowMs: number): number {
  const shifted = new Date(nowMs + CORDOBA_OFFSET_MS);
  const dayStartShifted = Date.UTC(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate(),
  );
  return dayStartShifted - CORDOBA_OFFSET_MS;
}

export function currentPeriodWindow(
  frequency: NotificationSettings["frequency"],
  nowMs: number,
): { periodStart: Date; periodEnd: Date } {
  const dayStart = cordobaStartOfDayMs(nowMs);
  if (frequency === "daily") {
    return { periodStart: new Date(dayStart), periodEnd: new Date(nowMs) };
  }
  const shifted = new Date(nowMs + CORDOBA_OFFSET_MS);
  const daysSinceMonday = (shifted.getUTCDay() + 6) % 7;
  return { periodStart: new Date(dayStart - daysSinceMonday * DAY_MS), periodEnd: new Date(nowMs) };
}

export interface LoadSummaryItemsParams {
  from: Date;
  to: Date;
  platforms?: string[] | undefined;
}

export async function loadSummaryItems(
  db: Db,
  params: LoadSummaryItemsParams,
): Promise<SummaryItem[]> {
  const rows = await searchChanges(db, {
    from: params.from.getTime(),
    to: params.to.getTime(),
    limit: 500,
  });
  const allowed = params.platforms ?? [];
  return rows
    .filter((row) => allowed.length === 0 || allowed.includes(row.entity.platformId))
    .map((row): SummaryItem => {
      const severity: Severity = (SEVERITIES as readonly string[]).includes(row.change.severity)
        ? (row.change.severity as Severity)
        : "info";
      const url = row.change.evidenceUrl ?? row.entity.canonicalUrl ?? undefined;
      return {
        id: row.change.id,
        title: row.change.summary ?? row.entity.externalKey,
        severity,
        platform: row.entity.platformId,
        publishedAt: row.change.detectedAt,
        ...(url ? { url } : {}),
      };
    });
}

export interface PeriodReports {
  periodStart: Date;
  periodEnd: Date;
  reports: SummaryReport[];
}

export async function buildReportsForPeriod(
  db: Db,
  settings: NotificationSettings,
  nowMs: number,
): Promise<PeriodReports> {
  const { periodStart, periodEnd } = currentPeriodWindow(settings.frequency, nowMs);
  const items = await loadSummaryItems(db, {
    from: periodStart,
    to: periodEnd,
    platforms: settings.platforms,
  });
  const reports = buildSummaryReport(items, {
    minSeverity: settings.minSeverity,
    maxItemsPerPlatform: settings.maxItems,
    periodStart,
    periodEnd,
  });
  return { periodStart, periodEnd, reports };
}
