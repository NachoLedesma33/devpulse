import { randomUUID } from "node:crypto";

import { and, eq, sql } from "drizzle-orm";

import { NOT_REPORTED } from "@/lib/collectors/adapters/model-catalog";
import type { Db } from "@/lib/db/client";
import { entities, models, type NewModel } from "@/lib/db/schema";

/**
 * Proyección de `models` desde el último snapshot de cada entidad (F5-01).
 *
 * La tabla `models` es una vista materializada del catálogo para consultas
 * rápidas (filtros por proveedor, gratis, contexto). La fuente de verdad
 * siguen siendo `entities` + `snapshots`: reproyectar nunca inventa datos,
 * los campos no publicados quedan en `null` pero el snapshot conserva el
 * sentinela `__not_reported__`.
 *
 * F8: el último snapshot y el upsert se agrupan por lotes en vez de un
 * roundtrip por entidad.
 */

const CHUNK = 100;

function chunks<T>(items: readonly T[], size = CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size) as T[]);
  }
  return out;
}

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

interface LatestPayloadRow {
  entityId: string;
  payload: unknown;
}

/** Upsert idempotente de `models` para las entidades del catálogo. */
export async function projectModels(
  db: Db,
  options: ProjectModelsOptions = {},
): Promise<{ projected: number }> {
  const { platformId, entityType = "model", now = new Date() } = options;

  const filters = [eq(entities.entityType, entityType)];
  if (platformId) filters.push(eq(entities.platformId, platformId));
  const entityRows = await db
    .select({ id: entities.id })
    .from(entities)
    .where(and(...filters));

  const entityIds = entityRows.map((r) => r.id);
  const payloadByEntity = new Map<string, unknown>();
  for (const idChunk of chunks(entityIds)) {
    const ids = sql.join(
      idChunk.map((id) => sql`${id}`),
      sql`, `,
    );
    const rows = await db.all<LatestPayloadRow>(
      sql`SELECT entity_id AS entityId, payload FROM (
        SELECT entity_id, payload,
               ROW_NUMBER() OVER (PARTITION BY entity_id ORDER BY captured_at DESC, id DESC) AS rn
        FROM snapshots WHERE entity_id IN (${ids})
      ) WHERE rn = 1`,
    );
    for (const row of rows) {
      payloadByEntity.set(row.entityId, row.payload);
    }
  }

  const values: NewModel[] = [];
  for (const entityId of entityIds) {
    const rawPayload = payloadByEntity.get(entityId);
    if (!rawPayload) continue;
    const payload =
      typeof rawPayload === "string"
        ? (JSON.parse(rawPayload) as SnapshotLike)
        : (rawPayload as SnapshotLike);
    const projection = projectionFromSnapshot(payload);
    values.push({
      id: randomUUID(),
      entityId,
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
    });
  }

  const excluded = (column: { name: string }) => sql.raw(`excluded."${column.name}"`);
  for (const group of chunks(values)) {
    await db
      .insert(models)
      .values(group)
      .onConflictDoUpdate({
        target: models.entityId,
        set: {
          name: excluded(models.name),
          provider: excluded(models.provider),
          inputPrice: excluded(models.inputPrice),
          outputPrice: excluded(models.outputPrice),
          currency: excluded(models.currency),
          contextWindow: excluded(models.contextWindow),
          capabilities: excluded(models.capabilities),
          freeState: excluded(models.freeState),
          availability: excluded(models.availability),
          lastUpdatedAt: excluded(models.lastUpdatedAt),
        },
      });
  }

  return { projected: values.length };
}
