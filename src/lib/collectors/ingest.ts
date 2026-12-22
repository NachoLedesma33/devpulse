import { randomUUID } from "node:crypto";

import { and, eq, inArray, sql } from "drizzle-orm";

import type { Db } from "@/lib/db/client";
import { entities, snapshots } from "@/lib/db/schema";

import type { NormalizedDocument } from "./types";

/**
 * Persistencia de una corrida real (F2-07).
 *
 * Por cada `NormalizedDocument`: hace upsert de la entidad estable
 * (`platformId` + `entityType` + `externalKey`, índice único del esquema) y
 * guarda un snapshot solo cuando el `contentHash` difiere del último. Así dos
 * corridas con el mismo contenido no duplican entidades ni snapshots.
 *
 * Las consultas se agrupan por lotes (F8): en lugar de ~4 queries secuenciales
 * por documento contra la BD remota, se resuelven entidades y últimos snapshots
 * en bloques y se insertan/actualizan en lote dentro de una sola transacción.
 */

const CHUNK = 200;

function chunks<T>(items: readonly T[], size = CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size) as T[]);
  }
  return out;
}

export interface PersistParams {
  db: Db;
  sourceId: string;
  platformId: string;
  /** Instante de la corrida (epoch ms UTC). */
  now: number;
  docs: readonly NormalizedDocument[];
}

export interface PersistResult {
  itemsFetched: number;
  entitiesCreated: number;
  entitiesUpdated: number;
  snapshotsInserted: number;
  /** IDs de entidad tocados (para detección de cambios posterior). */
  entityIds: string[];
  /** IDs de entidad con un snapshot nuevo (únicos candidatos a nuevos cambios). */
  changedEntityIds: string[];
}

interface LatestSnapshotRow {
  entityId: string;
  contentHash: string;
}

export async function persistDocuments(params: PersistParams): Promise<PersistResult> {
  const { db, sourceId, platformId, now, docs } = params;
  const nowDate = new Date(now);

  return db.transaction(async (tx) => {
    const externalKeys = [...new Set(docs.map((d) => d.externalKey))];
    const entityTypes = [...new Set(docs.map((d) => d.entityType))];
    const keyOf = (entityType: string, externalKey: string) => `${entityType}\0${externalKey}`;

    const existingByKey = new Map<string, string>();
    for (const keyChunk of chunks(externalKeys)) {
      const rows = await tx
        .select({
          id: entities.id,
          entityType: entities.entityType,
          externalKey: entities.externalKey,
        })
        .from(entities)
        .where(
          and(
            eq(entities.platformId, platformId),
            inArray(entities.entityType, entityTypes),
            inArray(entities.externalKey, keyChunk),
          ),
        );
      for (const row of rows) {
        existingByKey.set(keyOf(row.entityType, row.externalKey), row.id);
      }
    }

    const resolved = docs.map((doc) => {
      const key = keyOf(doc.entityType, doc.externalKey);
      const existingId = existingByKey.get(key);
      return {
        doc,
        entityId: existingId ?? randomUUID(),
        existing: existingId !== undefined,
      };
    });

    const newRows = resolved.filter((r) => !r.existing);
    for (const group of chunks(newRows)) {
      await tx.insert(entities).values(
        group.map((r) => ({
          id: r.entityId,
          platformId,
          sourceId,
          entityType: r.doc.entityType,
          externalKey: r.doc.externalKey,
          canonicalUrl: r.doc.canonicalUrl ?? null,
          firstSeenAt: nowDate,
          lastSeenAt: nowDate,
        })),
      );
    }

    const updateRows = resolved.filter((r) => r.existing);
    for (const group of chunks(updateRows)) {
      const cases = sql.join(
        group.map((r) => sql`WHEN ${r.entityId} THEN ${r.doc.canonicalUrl ?? null}`),
        sql` `,
      );
      await tx
        .update(entities)
        .set({
          lastSeenAt: nowDate,
          canonicalUrl: sql`CASE ${entities.id} ${cases} ELSE ${entities.canonicalUrl} END`,
        })
        .where(
          inArray(
            entities.id,
            group.map((r) => r.entityId),
          ),
        );
    }

    const allEntityIds = [...new Set(resolved.map((r) => r.entityId))];
    const latestByEntity = new Map<string, string>();
    for (const idChunk of chunks(allEntityIds)) {
      const ids = sql.join(
        idChunk.map((id) => sql`${id}`),
        sql`, `,
      );
      const rows = await tx.all<LatestSnapshotRow>(
        sql`SELECT entity_id AS entityId, content_hash AS contentHash FROM (
          SELECT entity_id, content_hash,
                 ROW_NUMBER() OVER (PARTITION BY entity_id ORDER BY captured_at DESC, id DESC) AS rn
          FROM snapshots WHERE entity_id IN (${ids})
        ) WHERE rn = 1`,
      );
      for (const row of rows) {
        latestByEntity.set(row.entityId, row.contentHash);
      }
    }

    const toSnapshot = resolved.filter((r) => latestByEntity.get(r.entityId) !== r.doc.contentHash);
    for (const group of chunks(toSnapshot)) {
      await tx.insert(snapshots).values(
        group.map((r) => ({
          id: randomUUID(),
          entityId: r.entityId,
          capturedAt: nowDate,
          contentHash: r.doc.contentHash,
          payload: r.doc,
          sourceUrl: r.doc.canonicalUrl ?? null,
        })),
      );
    }

    return {
      itemsFetched: docs.length,
      entitiesCreated: newRows.length,
      entitiesUpdated: updateRows.length,
      snapshotsInserted: toSnapshot.length,
      entityIds: resolved.map((r) => r.entityId),
      changedEntityIds: [...new Set(toSnapshot.map((r) => r.entityId))],
    };
  });
}
