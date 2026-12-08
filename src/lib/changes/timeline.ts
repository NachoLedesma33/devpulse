const DAY_MS = 86_400_000;
const TZ = "America/Argentina/Cordoba";

const KEY = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const LABEL = new Intl.DateTimeFormat("es-AR", {
  timeZone: TZ,
  day: "2-digit",
  month: "2-digit",
});

export interface TimelinePoint {
  /** Día ISO en TZ Córdoba (YYYY-MM-DD). */
  date: string;
  label: string;
  total: number;
}

/** Inicio (epoch ms) de la ventana de `days` días que termina hoy. */
export function timelineWindowStart(days = 15, now = Date.now()): number {
  return now - (days - 1) * DAY_MS;
}

/**
 * Serie diaria para gráficos (F4-08): rellena con cero los días sin cambios
 * para que el eje sea continuo. `now` se inyecta para mantenerlo determinista.
 */
export function buildTimeline(dates: Date[], days = 15, now = new Date()): TimelinePoint[] {
  const counts = new Map<string, number>();
  for (const date of dates) {
    const key = KEY.format(date);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const points: TimelinePoint[] = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const day = new Date(now.getTime() - offset * DAY_MS);
    const key = KEY.format(day);
    points.push({ date: key, label: LABEL.format(day), total: counts.get(key) ?? 0 });
  }
  return points;
}
