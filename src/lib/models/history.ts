import { NOT_REPORTED } from "@/lib/collectors/adapters/model-catalog";

/**
 * Historial de un modelo a partir de sus snapshots (F5-03).
 *
 * Cada punto es un snapshot con su fecha: precio por millón y ventana de
 * contexto tal como los publicó la fuente en ese momento. Los campos que la
 * fuente no informa quedan en `null` (el snapshot conserva el sentinela), así
 * que un cambio de `null` a un número se lee como «la fuente empezó a
 * publicarlo», no como un cambio de precio.
 */

export interface ModelSnapshotLike {
  capturedAt: Date;
  payload: unknown;
}

export interface ModelHistoryPoint {
  capturedAt: Date;
  inputPrice: string | null;
  outputPrice: string | null;
  contextWindow: number | null;
  modality: string | null;
  /** Campos que difieren del snapshot anterior (vacío en el primero). */
  changed: string[];
}

function reported(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" && value !== NOT_REPORTED ? value : null;
}

function count(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function fieldsOf(payload: unknown): Record<string, unknown> {
  const fields = (payload as { fields?: unknown } | null)?.fields;
  return fields && typeof fields === "object" ? (fields as Record<string, unknown>) : {};
}

/** Serie ascendente por fecha, con los campos que cambiaron en cada paso. */
export function buildModelHistory(snapshots: readonly ModelSnapshotLike[]): ModelHistoryPoint[] {
  const ordered = [...snapshots].sort((a, b) => a.capturedAt.getTime() - b.capturedAt.getTime());
  const points: ModelHistoryPoint[] = [];
  let previous: ModelHistoryPoint | undefined;

  for (const snapshot of ordered) {
    const fields = fieldsOf(snapshot.payload);
    const point: ModelHistoryPoint = {
      capturedAt: snapshot.capturedAt,
      inputPrice: reported(fields.inputPrice),
      outputPrice: reported(fields.outputPrice),
      contextWindow: count(fields.contextWindow),
      modality: reported(fields.modality),
      changed: [],
    };
    if (previous) {
      if (previous.inputPrice !== point.inputPrice) point.changed.push("inputPrice");
      if (previous.outputPrice !== point.outputPrice) point.changed.push("outputPrice");
      if (previous.contextWindow !== point.contextWindow) point.changed.push("contextWindow");
    }
    points.push(point);
    previous = point;
  }

  return points;
}
