import { randomUUID } from "node:crypto";

import { asc, eq } from "drizzle-orm";

import type { NormalizedDocument } from "@/lib/collectors/types";
import type { Db } from "@/lib/db/client";
import { changes, entities, snapshots, sources } from "@/lib/db/schema";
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
 */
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
  const { db, entityId } = params;

  const [scope] = await db
    .select({ kind: sources.kind })
    .from(entities)
    .innerJoin(sources, eq(entities.sourceId, sources.id))
    .where(eq(entities.id, entityId));
  const sourceKind = asSourceKind(scope?.kind);

  const rows = await db
    .select()
    .from(snapshots)
    .where(eq(snapshots.entityId, entityId))
    .orderBy(asc(snapshots.capturedAt), asc(snapshots.id));

  let inserted = 0;
  let skipped = 0;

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

    const created = await db
      .insert(changes)
      .values({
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
      })
      .onConflictDoNothing({ target: changes.dedupeKey })
      .returning({ id: changes.id });

    if (created.length > 0) inserted += 1;
    else skipped += 1;
  }

  return { inserted, skipped };
}
