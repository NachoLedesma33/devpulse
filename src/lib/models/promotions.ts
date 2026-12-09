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

export function formatPromotionDate(value: Date | null | undefined): string {
  if (!value) return "sin fecha declarada";
  return new Intl.DateTimeFormat("es-AR", {
    day: "numeric",
    month: "numeric",
    year: "numeric",
    timeZone: "America/Argentina/Cordoba",
  }).format(value);
}
