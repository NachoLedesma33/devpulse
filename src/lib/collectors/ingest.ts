import { randomUUID } from "node:crypto";

import { and, desc, eq } from "drizzle-orm";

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
 */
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
}

export async function persistDocuments(params: PersistParams): Promise<PersistResult> {
  const { db, sourceId, platformId, now, docs } = params;
  const nowDate = new Date(now);

  return db.transaction(async (tx) => {
    let entitiesCreated = 0;
    let entitiesUpdated = 0;
    let snapshotsInserted = 0;
    const entityIds: string[] = [];

    for (const doc of docs) {
      const [existing] = await tx
        .select({ id: entities.id })
        .from(entities)
        .where(
          and(
            eq(entities.platformId, platformId),
            eq(entities.entityType, doc.entityType),
            eq(entities.externalKey, doc.externalKey),
          ),
        )
        .limit(1);

      let entityId: string;
      const canonicalUrl = doc.canonicalUrl ?? null;

      if (!existing) {
        entityId = randomUUID();
        await tx.insert(entities).values({
          id: entityId,
          platformId,
          sourceId,
          entityType: doc.entityType,
          externalKey: doc.externalKey,
          canonicalUrl,
          firstSeenAt: nowDate,
          lastSeenAt: nowDate,
        });
        entitiesCreated += 1;
      } else {
        entityId = existing.id;
        await tx
          .update(entities)
          .set({ lastSeenAt: nowDate, canonicalUrl })
          .where(eq(entities.id, entityId));
        entitiesUpdated += 1;
      }

      entityIds.push(entityId);

      const [lastSnapshot] = await tx
        .select({ contentHash: snapshots.contentHash })
        .from(snapshots)
        .where(eq(snapshots.entityId, entityId))
        .orderBy(desc(snapshots.capturedAt))
        .limit(1);

      if (!lastSnapshot || lastSnapshot.contentHash !== doc.contentHash) {
        await tx.insert(snapshots).values({
          id: randomUUID(),
          entityId,
          capturedAt: nowDate,
          contentHash: doc.contentHash,
          payload: doc,
          sourceUrl: doc.canonicalUrl ?? null,
        });
        snapshotsInserted += 1;
      }
    }

    return {
      itemsFetched: docs.length,
      entitiesCreated,
      entitiesUpdated,
      snapshotsInserted,
      entityIds,
    };
  });
}
