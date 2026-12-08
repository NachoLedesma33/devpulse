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
