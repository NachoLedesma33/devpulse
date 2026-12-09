/**
 * Formato de campos de modelo para UI (F5-05).
 * `null` = la fuente no lo publica → «sin dato», nunca "0".
 */

const NUMBER = new Intl.NumberFormat("es-AR");
const MONEY = new Intl.NumberFormat("es-AR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatModelPrice(value: string | null): string {
  if (value === null) return "sin dato";
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return value;
  if (parsed === 0) return "gratis";
  return `US$ ${MONEY.format(parsed)}`;
}

export function formatModelContext(value: number | null): string {
  return value === null ? "sin dato" : `${NUMBER.format(value)} tokens`;
}

export function formatModelFreeState(value: string | null | undefined): string {
  if (value === "free") return "Gratis";
  if (value === "paid") return "Pago";
  return "Sin dato";
}

export function formatModelModality(
  capabilities: Record<string, unknown> | null | undefined,
): string {
  const modality = capabilities?.modality;
  return typeof modality === "string" && modality.trim() !== "" ? modality : "sin dato";
}
