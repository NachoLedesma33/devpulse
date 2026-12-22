import { randomUUID } from "node:crypto";

import { asc, eq, inArray } from "drizzle-orm";

import type { NormalizedDocument } from "@/lib/collectors/types";
import type { Db } from "@/lib/db/client";
import { changes, entities, snapshots, sources, type NewChange } from "@/lib/db/schema";
import {
  asSourceKind,
  buildEvidence,
  confidenceFor,
  fieldCompleteness,
  matchRule,
} from "@/lib/engines/classification";

import { detectChange } from "./detector";

/**
 * Persistencia del cambio (F3-05, F3-06, F3-08).
 *
 * Recorre todos los snapshots de una entidad en orden cronológico y compara
 * cada par consecutivo (A→B→C): el cambio de C lleva `previous_snapshot_id = B`.
 * La inserción usa `dedupe_key` único con `onConflictDoNothing`, de modo que
 * reprocesar la misma serie inserta 0 cambios nuevos.
 *
 * `detectChangesForEntities` agrupa la lectura y la inserción por lotes (F8)
 * para evitar un roundtrip por entidad contra la BD remota.
 */

const CHUNK = 100;

function chunks<T>(items: readonly T[], size = CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size) as T[]);
  }
  return out;
}

export interface DetectChangesParams {
  db: Db;
  entityId: string;
}

export interface DetectChangesResult {
  inserted: number;
  skipped: number;
}

export async function detectAndPersistChanges(
  params: DetectChangesParams,
): Promise<DetectChangesResult> {
  return detectChangesForEntities({ db: params.db, entityIds: [params.entityId] });
}

export interface DetectChangesBatchParams {
  db: Db;
  entityIds: readonly string[];
}

/** Detecta y persiste cambios para varias entidades en lotes. */
export async function detectChangesForEntities(
  params: DetectChangesBatchParams,
): Promise<DetectChangesResult> {
  const { db, entityIds } = params;
  const uniqueIds = [...new Set(entityIds)];
  if (uniqueIds.length === 0) return { inserted: 0, skipped: 0 };

  const kindByEntity = new Map<string, ReturnType<typeof asSourceKind>>();
  const snapshotsByEntity = new Map<string, (typeof snapshots.$inferSelect)[]>();

  for (const idChunk of chunks(uniqueIds)) {
    const scopes = await db
      .select({ id: entities.id, kind: sources.kind })
      .from(entities)
      .innerJoin(sources, eq(entities.sourceId, sources.id))
      .where(inArray(entities.id, idChunk));
    for (const scope of scopes) {
      kindByEntity.set(scope.id, asSourceKind(scope.kind));
    }

    const rows = await db
      .select()
      .from(snapshots)
      .where(inArray(snapshots.entityId, idChunk))
      .orderBy(asc(snapshots.entityId), asc(snapshots.capturedAt), asc(snapshots.id));
    for (const row of rows) {
      const list = snapshotsByEntity.get(row.entityId) ?? [];
      list.push(row);
      snapshotsByEntity.set(row.entityId, list);
    }
  }

  const drafts: NewChange[] = [];
  for (const entityId of uniqueIds) {
    const rows = snapshotsByEntity.get(entityId) ?? [];
    const sourceKind = kindByEntity.get(entityId) ?? asSourceKind(undefined);

    for (let i = 0; i < rows.length; i++) {
      const current = rows[i];
      if (!current) continue;
      const previous = i > 0 ? rows[i - 1] : undefined;

      const draft = detectChange({
        entityId,
        current: current.payload as NormalizedDocument,
        previous: previous ? (previous.payload as NormalizedDocument) : null,
        previousHash: previous?.contentHash ?? null,
        newHash: current.contentHash,
        evidenceUrl: current.sourceUrl ?? null,
      });
      if (!draft) continue;

      const rule = matchRule(draft.changeType);
      const confidence = confidenceFor({
        sourceKind,
        completeness: fieldCompleteness((current.payload as NormalizedDocument).fields),
        hasEvidenceUrl: draft.evidenceUrl !== null,
      });
      const evidence = buildEvidence({
        changeType: draft.changeType,
        summary: draft.summary,
        rule,
        evidenceUrl: draft.evidenceUrl,
      });

      drafts.push({
        id: randomUUID(),
        entityId,
        snapshotId: current.id,
        previousSnapshotId: previous?.id ?? null,
        changeType: draft.changeType,
        severity: draft.severity,
        matchedRule: rule.id,
        confidence,
        hecho: evidence.hecho,
        interpretacion: evidence.interpretacion,
        hipotesis: evidence.hipotesis,
        detectedAt: current.capturedAt,
        summary: draft.summary,
        changedFields: draft.changedFields as Record<string, unknown>,
        evidenceUrl: draft.evidenceUrl,
        dedupeKey: draft.dedupeKey,
      });
    }
  }

  let inserted = 0;
  for (const group of chunks(drafts)) {
    const created = await db
      .insert(changes)
      .values(group)
      .onConflictDoNothing({ target: changes.dedupeKey })
      .returning({ id: changes.id });
    inserted += created.length;
  }

  return { inserted, skipped: drafts.length - inserted };
}
