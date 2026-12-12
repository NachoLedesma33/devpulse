import type { PromotionStatus } from "@/lib/db/schema";

/**
 * Estado de una promoción (F5-04).
 *
 * Regla dura: `active` **solo** si la fuente declara fechas que cubren el
 * momento actual. Sin fechas el estado es `unknown` aunque la fuente diga
 * «promoción»: no se afirma vigencia a partir de un texto sin ventana.
 * Los límites son inclusivos: el día de inicio ya está activa y el día de fin
 * todavía lo está.
 */

export interface PromotionWindow {
  startsAt?: Date | null | undefined;
  endsAt?: Date | null | undefined;
}

/** Estado efectivo a partir de las fechas declaradas por la fuente. */
export function classifyPromotion(
  window: PromotionWindow,
  now: Date = new Date(),
): PromotionStatus {
  const { startsAt, endsAt } = window;
  if (!startsAt && !endsAt) return "unknown";

  const current = now.getTime();
  if (endsAt && current > endsAt.getTime()) return "expired";
  if (startsAt && current < startsAt.getTime()) return "upcoming";
  return "active";
}

/** Etiqueta en español para la UI. */
export function promotionStatusLabel(status: PromotionStatus): string {
  switch (status) {
    case "active":
      return "Activa";
    case "upcoming":
      return "Programada";
    case "extended":
      return "Extendida";
    case "expired":
      return "Vencida";
    case "cancelled":
      return "Cancelada";
    default:
      return "Sin fechas declaradas";
  }
}

/** Explicación de por qué no se afirma vigencia cuando faltan fechas. */
export function promotionStatusNote(window: PromotionWindow): string {
  const { startsAt, endsAt } = window;
  if (!startsAt && !endsAt) {
    return "La fuente no declara fechas de inicio ni de fin: no se afirma que esté vigente.";
  }
  if (!startsAt) return "La fuente no declara fecha de inicio; solo se conoce el fin.";
  if (!endsAt) return "La fuente no declara fecha de fin; solo se conoce el inicio.";
  return "";
}

function relativeSpan(targetMs: number, nowMs: number): string {
  const diffMs = targetMs - nowMs;
  const prefix = diffMs >= 0 ? "en" : "hace";
  const absMs = Math.abs(diffMs);
  if (absMs < 60_000) return diffMs >= 0 ? "en instantes" : "hace instantes";
  const minutes = Math.floor(absMs / 60_000);
  if (minutes < 60) return `${prefix} ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${prefix} ${hours} h`;
  const days = Math.floor(hours / 24);
  return days === 1 ? `${prefix} 1 día` : `${prefix} ${days} días`;
}

/** Cuenta regresiva legible («Vence en 3 días»); vacía si no hay fecha útil. */
export function promotionRelativeNote(window: PromotionWindow, now: Date = new Date()): string {
  const status = classifyPromotion(window, now);
  const nowMs = now.getTime();
  if (status === "active" && window.endsAt) {
    return `Vence ${relativeSpan(window.endsAt.getTime(), nowMs)}`;
  }
  if (status === "upcoming" && window.startsAt) {
    return `Empieza ${relativeSpan(window.startsAt.getTime(), nowMs)}`;
  }
  if (status === "expired" && window.endsAt) {
    return `Venció ${relativeSpan(window.endsAt.getTime(), nowMs)}`;
  }
  return "";
}

export function formatPromotionDate(value: Date | null | undefined): string {
  if (!value) return "sin fecha declarada";
  return new Intl.DateTimeFormat("es-AR", {
    day: "numeric",
    month: "numeric",
    year: "numeric",
    timeZone: "America/Argentina/Cordoba",
  }).format(value);
}
