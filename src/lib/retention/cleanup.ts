import { randomUUID } from "node:crypto";

import { and, eq, lt, notExists, or, sql } from "drizzle-orm";

import type { Db } from "@/lib/db/client";
import { changes, runs, snapshots } from "@/lib/db/schema";

import { computeRetentionCutoff, DEFAULT_TIME_ZONE, type RetentionDays } from "./policy";

const MS_PER_DAY = 86_400_000;
const RETENTION_JOB = "retention";

export interface RetentionOptions {
  now?: Date;
  days: RetentionDays;
  timeZone?: string;
}

export interface RetentionResult {
  cutoff: Date;
  deletedChanges: number;
  deletedSnapshots: number;
  deletedRuns: number;
}

/**
 * Limpieza por retención (SDD §4.3), en una sola transacción:
 *   1. `changes` vencidos y no `pinned`.
 *   2. `snapshots` vencidos que ya no referencie ningún `change` vivo.
 *   3. `runs` operativos vencidos.
 *   4. Registra conteos en `runs`.
 *
 * Si algo falla, la transacción revierte (no hay borrado parcial) y se deja
 * un `run` de error best-effort.
 */
export async function runRetention(db: Db, options: RetentionOptions): Promise<RetentionResult> {
  const now = options.now ?? new Date();
  const timeZone = options.timeZone ?? DEFAULT_TIME_ZONE;
  const cutoff = computeRetentionCutoff(now, options.days, timeZone);
  const slotKey = String(Math.floor(now.getTime() / MS_PER_DAY));

  try {
    return await db.transaction(async (tx) => {
      const deletedChangeRows = await tx
        .delete(changes)
        .where(and(lt(changes.detectedAt, cutoff), eq(changes.pinned, false)))
        .returning({ id: changes.id });

      const deletedSnapshotRows = await tx
        .delete(snapshots)
        .where(
          and(
            lt(snapshots.capturedAt, cutoff),
            notExists(
              tx
                .select({ one: sql`1` })
                .from(changes)
                .where(
                  or(
                    eq(changes.snapshotId, snapshots.id),
                    eq(changes.previousSnapshotId, snapshots.id),
                  ),
                ),
            ),
          ),
        )
        .returning({ id: snapshots.id });

      const deletedRunRows = await tx
        .delete(runs)
        .where(lt(runs.startedAt, cutoff))
        .returning({ id: runs.id });

      await tx
        .insert(runs)
        .values({
          id: randomUUID(),
          job: RETENTION_JOB,
          slotKey,
          startedAt: now,
          finishedAt: new Date(),
          status: "success",
          itemsFetched: deletedSnapshotRows.length + deletedRunRows.length,
          changesDetected: deletedChangeRows.length,
        })
        .onConflictDoNothing();

      return {
        cutoff,
        deletedChanges: deletedChangeRows.length,
        deletedSnapshots: deletedSnapshotRows.length,
        deletedRuns: deletedRunRows.length,
      };
    });
  } catch (error) {
    try {
      await db
        .insert(runs)
        .values({
          id: randomUUID(),
          job: RETENTION_JOB,
          slotKey,
          startedAt: now,
          finishedAt: new Date(),
          status: "error",
          errorCode: "RETENTION_FAILED",
          errorMessage: error instanceof Error ? error.message : String(error),
        })
        .onConflictDoNothing();
    } catch {
      // Si la base está rota no podemos registrar nada; no enmascaramos el error original.
    }
    throw error;
  }
}
