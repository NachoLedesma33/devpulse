import { randomUUID } from "node:crypto";

import { and, desc, eq } from "drizzle-orm";

import { NOT_REPORTED } from "@/lib/collectors/adapters/model-catalog";
import type { Db } from "@/lib/db/client";
import { entities, models, snapshots } from "@/lib/db/schema";

/**
 * Proyección de `models` desde el último snapshot de cada entidad (F5-01).
 *
 * La tabla `models` es una vista materializada del catálogo para consultas
 * rápidas (filtros por proveedor, gratis, contexto). La fuente de verdad
 * siguen siendo `entities` + `snapshots`: reproyectar nunca inventa datos,
 * los campos no publicados quedan en `null` pero el snapshot conserva el
 * sentinela `__not_reported__`.
 */

export type ModelFreeState = "free" | "paid" | "unknown";
export type ModelAvailability = "available" | "unknown" | "retired";

export interface ModelProjection {
  name: string;
  provider: string;
  inputPrice: string | null;
  outputPrice: string | null;
  currency: string | null;
  contextWindow: number | null;
  capabilities: Record<string, unknown>;
  freeState: ModelFreeState;
  availability: ModelAvailability;
}

interface SnapshotLike {
  title?: string | undefined;
  fields?: Record<string, unknown> | undefined;
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value : undefined;
}

function reported(value: unknown): string | null {
  const parsed = text(value);
  return parsed && parsed !== NOT_REPORTED ? parsed : null;
}

function count(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Mapea el payload de un snapshot de modelo a las columnas de `models`. */
export function projectionFromSnapshot(snapshot: SnapshotLike): ModelProjection {
  const fields = snapshot.fields ?? {};
  const freeStateRaw = text(fields.freeState);
  const availabilityRaw = text(fields.availability);

  return {
    name: text(snapshot.title) ?? "Modelo sin nombre",
    provider: text(fields.provider) ?? "unknown",
    inputPrice: reported(fields.inputPrice),
    outputPrice: reported(fields.outputPrice),
    currency: reported(fields.currency),
    contextWindow: count(fields.contextWindow),
    capabilities: {
      maxOutput: count(fields.maxOutput),
      modality: reported(fields.modality),
      priceUnit: reported(fields.priceUnit),
      deprecated: fields.deprecated === true,
      catalog: reported(fields.catalog),
      modelType: reported(fields.modelType),
      releaseDate: reported(fields.releaseDate),
    },
    freeState:
      freeStateRaw === "free" || freeStateRaw === "paid"
        ? freeStateRaw
        : ("unknown" as ModelFreeState),
    availability:
      availabilityRaw === "retired"
        ? ("retired" as ModelAvailability)
        : ("available" as ModelAvailability),
  };
}

export interface ProjectModelsOptions {
  platformId?: string | undefined;
  entityType?: string | undefined;
  now?: Date | undefined;
}

/** Upsert idempotente de `models` para las entidades del catálogo. */
export async function projectModels(
  db: Db,
  options: ProjectModelsOptions = {},
): Promise<{ projected: number }> {
  const { platformId, entityType = "model", now = new Date() } = options;

  const filters = [eq(entities.entityType, entityType)];
  if (platformId) filters.push(eq(entities.platformId, platformId));
  const rows = await db
    .select({ id: entities.id })
    .from(entities)
    .where(and(...filters));

  let projected = 0;
  for (const entity of rows) {
    const [snapshot] = await db
      .select({ payload: snapshots.payload })
      .from(snapshots)
      .where(eq(snapshots.entityId, entity.id))
      .orderBy(desc(snapshots.capturedAt))
      .limit(1);
    if (!snapshot?.payload) continue;

    const projection = projectionFromSnapshot(snapshot.payload as SnapshotLike);
    await db
      .insert(models)
      .values({
        id: randomUUID(),
        entityId: entity.id,
        name: projection.name,
        provider: projection.provider,
        inputPrice: projection.inputPrice,
        outputPrice: projection.outputPrice,
        currency: projection.currency,
        contextWindow: projection.contextWindow,
        capabilities: projection.capabilities,
        freeState: projection.freeState,
        availability: projection.availability,
        firstSeenAt: now,
        lastUpdatedAt: now,
      })
      .onConflictDoUpdate({
        target: models.entityId,
        set: {
          name: projection.name,
          provider: projection.provider,
          inputPrice: projection.inputPrice,
          outputPrice: projection.outputPrice,
          currency: projection.currency,
          contextWindow: projection.contextWindow,
          capabilities: projection.capabilities,
          freeState: projection.freeState,
          availability: projection.availability,
          lastUpdatedAt: now,
        },
      });
    projected += 1;
  }

  return { projected };
}
