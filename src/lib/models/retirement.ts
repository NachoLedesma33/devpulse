import { createHash, randomUUID } from "node:crypto";

import { and, asc, eq, inArray, sql } from "drizzle-orm";

import type { Db } from "@/lib/db/client";
import { changes, entities, models, runs } from "@/lib/db/schema";

/**
 * Detección de retiro (F5-06).
 *
 * Un modelo se considera retirado solo si estuvo ausente en **dos corridas
 * exitosas consecutivas** posteriores a su último avistamiento. Con una sola
 * corrida el estado es «posible retiro» y no se afirma nada: puede ser un
 * error de recolección o una baja temporal del proveedor.
 *
 * No inventa una observación: el cambio `REMOVED` se ancla al último snapshot
 * conocido de la entidad y su `dedupe_key` es estable, así que repetir la
 * detección no duplica cambios.
 *
 * F8: las actualizaciones de `models` y los cambios `REMOVED` se agrupan por
 * lotes en vez de un roundtrip por entidad.
 */

const CHUNK = 100;

function chunks<T>(items: readonly T[], size = CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size) as T[]);
  }
  return out;
}

export type RetirementStatus = "active" | "possible" | "retired";

/**
 * Corridas exitosas que ARRANCARON después del último avistamiento.
 * Se usa el inicio y no el fin: la corrida que avistó a la entidad termina
 * después de escribir `lastSeenAt` y no debe contarse como ausencia.
 */
export function countMissedRuns(lastSeenAt: Date, runStartedAts: readonly Date[]): number {
  return runStartedAts.filter((startedAt) => startedAt.getTime() > lastSeenAt.getTime()).length;
}

/** Dos ausencias consecutivas para afirmar el retiro; una sola no alcanza. */
export function retirementStatus(missedRuns: number): RetirementStatus {
  if (missedRuns >= 2) return "retired";
  if (missedRuns === 1) return "possible";
  return "active";
}

/** Lee el estado guardado en `models.capabilities.retirement.status`. */
export function retirementStatusFromCapabilities(
  capabilities: Record<string, unknown> | null | undefined,
): RetirementStatus | null {
  const retirement = capabilities?.retirement;
  if (!retirement || typeof retirement !== "object") return null;
  const status = (retirement as Record<string, unknown>).status;
  return status === "active" || status === "possible" || status === "retired" ? status : null;
}

export function retirementLabel(status: RetirementStatus): string {
  if (status === "retired") return "Retirado";
  if (status === "possible") return "Posible retiro";
  return "En catálogo";
}

export function retirementNote(status: RetirementStatus, missedRuns: number): string {
  if (status === "retired") {
    return `Ausente del catálogo en ${missedRuns} corridas exitosas seguidas: se marca como retirado.`;
  }
  if (status === "possible") {
    return "Ausente en la última corrida: puede ser una baja temporal o un error de recolección. No se afirma el retiro.";
  }
  return "";
}

export interface DetectRetirementsOptions {
  platformId?: string | undefined;
  entityType?: string | undefined;
  now?: Date | undefined;
}

export interface RetirementReport {
  retired: number;
  possible: number;
  changesInserted: number;
}

interface LatestSnapshotRow {
  entityId: string;
  id: string;
  contentHash: string;
}

/** Marca `models.availability` y registra un cambio `REMOVED` por retiro. */
export async function detectRetirements(
  db: Db,
  options: DetectRetirementsOptions = {},
): Promise<RetirementReport> {
  const { platformId, entityType = "model", now = new Date() } = options;

  const filters = [eq(entities.entityType, entityType)];
  if (platformId) filters.push(eq(entities.platformId, platformId));
  const rows = await db
    .select({
      entityId: entities.id,
      sourceId: entities.sourceId,
      lastSeenAt: entities.lastSeenAt,
      canonicalUrl: entities.canonicalUrl,
      availability: models.availability,
      capabilities: models.capabilities,
    })
    .from(entities)
    .innerJoin(models, eq(models.entityId, entities.id))
    .where(and(...filters));

  const runTimesByJob = new Map<string, Date[]>();
  for (const row of rows) {
    const job = `collect:${row.sourceId}`;
    if (runTimesByJob.has(job)) continue;
    const finished = await db
      .select({ startedAt: runs.startedAt })
      .from(runs)
      .where(and(eq(runs.job, job), eq(runs.status, "success")))
      .orderBy(asc(runs.startedAt));
    runTimesByJob.set(
      job,
      finished.map((run) => run.startedAt).filter((value): value is Date => value instanceof Date),
    );
  }

  const updates = rows.map((row) => {
    const runTimes = runTimesByJob.get(`collect:${row.sourceId}`) ?? [];
    const missed = countMissedRuns(row.lastSeenAt, runTimes);
    const status = retirementStatus(missed);
    const capabilities = {
      ...(row.capabilities ?? {}),
      retirement: { status, missedRuns: missed },
    };
    return {
      ...row,
      missed,
      status,
      capabilities,
      previousAvailability: row.availability,
      availability: status === "retired" ? "retired" : "available",
    };
  });

  for (const group of chunks(updates)) {
    const casesFor = (pick: (u: (typeof updates)[number]) => unknown) =>
      sql.join(
        group.map((u) => sql`WHEN ${u.entityId} THEN ${pick(u)}`),
        sql` `,
      );
    const bind = (value: unknown): string | number | null => {
      if (value === null || value === undefined) return null;
      if (value instanceof Date) return value.getTime();
      if (typeof value === "object") return JSON.stringify(value);
      return value as string | number;
    };
    const ids = group.map((u) => u.entityId);
    await db
      .update(models)
      .set({
        availability: sql`CASE ${models.entityId} ${casesFor((u) => u.availability)} ELSE ${models.availability} END`,
        capabilities: sql`CASE ${models.entityId} ${casesFor((u) => bind(u.capabilities))} ELSE ${models.capabilities} END`,
        lastUpdatedAt: now,
      })
      .where(inArray(models.entityId, ids));
  }

  const retired = updates.filter((u) => u.status === "retired");
  const retiredIds = retired.map((u) => u.entityId);
  const latestByEntity = new Map<string, LatestSnapshotRow>();
  for (const idChunk of chunks(retiredIds)) {
    const ids = sql.join(
      idChunk.map((id) => sql`${id}`),
      sql`, `,
    );
    const snaps = await db.all<LatestSnapshotRow>(
      sql`SELECT entity_id AS entityId, id, content_hash AS contentHash FROM (
        SELECT entity_id, id, content_hash,
               ROW_NUMBER() OVER (PARTITION BY entity_id ORDER BY captured_at DESC, id DESC) AS rn
        FROM snapshots WHERE entity_id IN (${ids})
      ) WHERE rn = 1`,
    );
    for (const snap of snaps) {
      latestByEntity.set(snap.entityId, snap);
    }
  }

  const changeRows = retired.flatMap((u) => {
    const snapshot = latestByEntity.get(u.entityId);
    if (!snapshot) return [];
    const dedupeKey = createHash("sha256")
      .update(`${u.entityId}|REMOVED|${snapshot.contentHash}`)
      .digest("hex");
    return [
      {
        id: randomUUID(),
        entityId: u.entityId,
        snapshotId: snapshot.id,
        previousSnapshotId: null,
        changeType: "REMOVED",
        severity: "medium",
        detectedAt: now,
        summary: retirementNote(u.status, u.missed),
        changedFields: {
          availability: { from: u.previousAvailability ?? "available", to: "retired" },
        },
        evidenceUrl: u.canonicalUrl ?? null,
        dedupeKey,
      },
    ];
  });

  let changesInserted = 0;
  for (const group of chunks(changeRows)) {
    const inserted = await db
      .insert(changes)
      .values(group)
      .onConflictDoNothing({ target: changes.dedupeKey })
      .returning({ id: changes.id });
    changesInserted += inserted.length;
  }

  return {
    retired: retired.length,
    possible: updates.filter((u) => u.status === "possible").length,
    changesInserted,
  };
}
