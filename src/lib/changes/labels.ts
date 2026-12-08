import type { ChangeType, Severity } from "@/lib/db/schema";

/** Etiquetas legibles de los tipos de cambio (SDD §6). */
export const CHANGE_TYPE_LABELS: Record<ChangeType, string> = {
  CREATED: "Creado",
  UPDATED: "Actualizado",
  REMOVED: "Retirado",
  RESTORED: "Restaurado",
  PRICE_CHANGED: "Cambio de precio",
  LIMIT_CHANGED: "Cambio de límite",
  AVAILABILITY_CHANGED: "Cambio de disponibilidad",
  PROMOTION_STARTED: "Promoción iniciada",
  PROMOTION_EXTENDED: "Promoción extendida",
  PROMOTION_ENDED: "Promoción finalizada",
  VERSION_RELEASED: "Versión publicada",
  FEATURE_ADDED: "Función agregada",
  FEATURE_REMOVED: "Función retirada",
  SECURITY_ADVISORY: "Aviso de seguridad",
};

export const SEVERITY_LABELS: Record<Severity, string> = {
  critical: "Crítico",
  high: "Alto",
  medium: "Medio",
  low: "Bajo",
  info: "Info",
};

/** Orden para los selects del feed (client-safe: no importa el runtime de schema). */
export const CHANGE_TYPE_ORDER: ChangeType[] = [
  "CREATED",
  "UPDATED",
  "REMOVED",
  "RESTORED",
  "PRICE_CHANGED",
  "LIMIT_CHANGED",
  "AVAILABILITY_CHANGED",
  "PROMOTION_STARTED",
  "PROMOTION_EXTENDED",
  "PROMOTION_ENDED",
  "VERSION_RELEASED",
  "FEATURE_ADDED",
  "FEATURE_REMOVED",
  "SECURITY_ADVISORY",
];

export const SEVERITY_ORDER: Severity[] = ["critical", "high", "medium", "low", "info"];
