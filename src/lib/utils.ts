export { cn } from "cn";

const DATE_TIME = new Intl.DateTimeFormat("es-AR", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "America/Argentina/Cordoba",
});

/** Fecha/hora determinista en TZ Córdoba (consistente server/cliente). */
export function formatDateTime(value: Date | number): string {
  return DATE_TIME.format(value instanceof Date ? value : new Date(value));
}

/** Edad legible («hace 3 h») para listados; la fecha completa va en `title`. */
export function formatRelativeTime(value: Date | number, nowMs: number = Date.now()): string {
  const thenMs = value instanceof Date ? value.getTime() : value;
  const diffMs = nowMs - thenMs;
  if (diffMs < 60_000) return "hace instantes";
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `hace ${hours} h`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "hace 1 día" : `hace ${days} días`;
}
