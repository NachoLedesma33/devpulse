import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";

import type { Db } from "@/lib/db/client";
import { runs, sources } from "@/lib/db/schema";

import { detectAndPersistChanges } from "../changes/flow";
import { persistDocuments } from "./ingest";
import { SsrfError } from "./http";
import type { FetchContext, SourceAdapter } from "./types";

/**
 * Registro de una ejecución de recolección (F2-08).
 *
 * - Idempotencia por slot: si ya existe un `run` para `(job, slotKey)`, no se
 *   vuelve a ejecutar (se devuelve el resultado previo).
 * - Éxito ⇒ `runs.status='success'` con `items_fetched` y `finished_at`.
 * - Error (red/SSRF/parseo) ⇒ `runs.status='error'` con `error_code`; nunca se
 *   propaga como excepción sin registrar.
 */
export type RunStatus = "success" | "error";

export interface RunCollectionParams {
  db: Db;
  source: { id: string; platformId: string; kind: string };
  adapter: SourceAdapter;
  ctx: FetchContext;
  /** Trabajo lógico (p. ej. `collect`). */
  job: string;
  /** Clave idempotente del slot (p. ej. el ISO de la ventana de 30 min). */
  slotKey: string;
  /** Inicio de la corrida (epoch ms UTC). */
  now: number;
  /** Fin de la corrida; por defecto `Date.now()`. */
  finishedAt?: number | undefined;
}

export interface RunCollectionResult {
  runId: string;
  status: RunStatus;
  /** `true` si ya existía un run para ese slot y no se reprocesó. */
  skipped: boolean;
  itemsFetched: number;
  changesDetected: number;
  snapshotsInserted: number;
  errorCode?: string | undefined;
}

/** Código estable a partir del error, para `runs.error_code`. */
function toErrorCode(error: unknown): string {
  if (error instanceof SsrfError) return "SSRF";
  if (error instanceof Error && error.name) {
    return error.name.toUpperCase().replace(/[^A-Z0-9]+/g, "_");
  }
  return "UNKNOWN";
}

function toErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.slice(0, 500);
}

export async function runCollection(params: RunCollectionParams): Promise<RunCollectionResult> {
  const { db, source, adapter, ctx, job, slotKey, now } = params;
  // El fin se resuelve al completar (no al entrar): si no, la duración
  // registrada en `runs` sería ~0 y F8-07 no podría medirse.
  const finishedAt = (): number => params.finishedAt ?? Date.now();

  const [existing] = await db
    .select()
    .from(runs)
    .where(and(eq(runs.job, job), eq(runs.slotKey, slotKey)))
    .limit(1);

  if (existing) {
    return {
      runId: existing.id,
      status: existing.status === "error" ? "error" : "success",
      skipped: true,
      itemsFetched: existing.itemsFetched,
      changesDetected: existing.changesDetected,
      snapshotsInserted: 0,
      errorCode: existing.errorCode ?? undefined,
    };
  }

  const runId = randomUUID();
  await db.insert(runs).values({
    id: runId,
    job,
    slotKey,
    startedAt: new Date(now),
    status: "running",
    itemsFetched: 0,
    changesDetected: 0,
  });

  try {
    const raws = await adapter.fetch(ctx);
    const docs = await Promise.all(raws.map((raw) => adapter.normalize(raw)));
    const persisted = await persistDocuments({
      db,
      sourceId: source.id,
      platformId: source.platformId,
      now,
      docs,
    });

    let changesDetected = 0;
    for (const entityId of persisted.entityIds) {
      const detected = await detectAndPersistChanges({ db, entityId });
      changesDetected += detected.inserted;
    }

    const finished = finishedAt();
    await db
      .update(runs)
      .set({
        status: "success",
        finishedAt: new Date(finished),
        itemsFetched: persisted.itemsFetched,
        changesDetected,
      })
      .where(eq(runs.id, runId));

    await db
      .update(sources)
      .set({ lastStatus: "success", lastSuccessAt: new Date(finished) })
      .where(eq(sources.id, source.id));

    return {
      runId,
      status: "success",
      skipped: false,
      itemsFetched: persisted.itemsFetched,
      changesDetected,
      snapshotsInserted: persisted.snapshotsInserted,
    };
  } catch (error) {
    const errorCode = toErrorCode(error);
    await db
      .update(runs)
      .set({
        status: "error",
        finishedAt: new Date(finishedAt()),
        itemsFetched: 0,
        changesDetected: 0,
        errorCode,
        errorMessage: toErrorMessage(error),
      })
      .where(eq(runs.id, runId));

    await db.update(sources).set({ lastStatus: "error" }).where(eq(sources.id, source.id));

    return {
      runId,
      status: "error",
      skipped: false,
      itemsFetched: 0,
      changesDetected: 0,
      snapshotsInserted: 0,
      errorCode,
    };
  }
}
