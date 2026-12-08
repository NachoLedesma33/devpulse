/**
 * Política de retención (SDD §4.2): 15 o 30 días configurables.
 *
 * El corte se calcula como la medianoche local de hace N días en la zona
 * configurada (default `America/Argentina/Cordoba`). Así "15 días" son días
 * de calendario del usuario, no bloques de 24 h corridos desde `now`.
 */

export const RETENTION_DAYS = [15, 30] as const;
export type RetentionDays = (typeof RETENTION_DAYS)[number];

export const DEFAULT_TIME_ZONE = "America/Argentina/Cordoba";

export function isRetentionDays(value: number): value is RetentionDays {
  return (RETENTION_DAYS as readonly number[]).includes(value);
}

type ZonedParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

function zonedParts(date: Date, timeZone: string): ZonedParts {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const fields: Record<string, string> = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== "literal") fields[part.type] = part.value;
  }
  return {
    year: Number(fields.year),
    month: Number(fields.month),
    day: Number(fields.day),
    hour: Number(fields.hour),
    minute: Number(fields.minute),
    second: Number(fields.second),
  };
}

const MS_PER_DAY = 86_400_000;

/**
 * Instante (UTC) que corresponde a la medianoche local de hace `days` días.
 * Todo lo anterior a ese instante está vencido.
 */
export function computeRetentionCutoff(
  now: Date,
  days: RetentionDays,
  timeZone: string = DEFAULT_TIME_ZONE,
): Date {
  if (!isRetentionDays(days)) {
    throw new Error(`Retención inválida: ${days} (permitido: 15 o 30)`);
  }

  const local = zonedParts(now, timeZone);
  // Offset de la zona en `now`: cuánto difiere la hora local de UTC.
  const localAsUtc = Date.UTC(
    local.year,
    local.month - 1,
    local.day,
    local.hour,
    local.minute,
    local.second,
  );
  const offsetMs = localAsUtc - now.getTime();

  // Medianoche local de hace N días, expresada primero como si fuera UTC.
  const targetMidnightAsUtc = Date.UTC(local.year, local.month - 1, local.day) - days * MS_PER_DAY;

  return new Date(targetMidnightAsUtc - offsetMs);
}
