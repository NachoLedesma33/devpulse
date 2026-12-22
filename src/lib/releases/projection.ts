import { randomUUID } from "node:crypto";

import { and, eq, inArray, sql } from "drizzle-orm";

import type { Db } from "@/lib/db/client";
import { entities, releases, RELEASE_CHANNELS, type ReleaseChannel } from "@/lib/db/schema";

/**
 * Proyección de `releases` desde el último snapshot de cada entidad (F6-01).
 *
 * Igual que `models`: `releases` es una vista materializada para consultas
 * rápidas y la fuente de verdad siguen siendo `entities` + `snapshots`.
 * Reprojectar no inventa datos: campo que la fuente no publica queda `null`.
 *
 * F8: lectura del último snapshot, consulta de existentes y escritura se
 * agrupan por lotes.
 */

const CHUNK = 100;

function chunks<T>(items: readonly T[], size = CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size) as T[]);
  }
  return out;
}

export interface ReleaseProjection {
  version: string;
  channel: ReleaseChannel;
  publishedAt: Date | null;
  notesUrl: string | null;
  highlights: Record<string, unknown> | null;
}

interface SnapshotLike {
  version?: unknown;
  externalKey?: unknown;
  canonicalUrl?: unknown;
  summary?: unknown;
  publishedAt?: unknown;
  fields?: Record<string, unknown> | undefined;
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
}

function channel(value: unknown): ReleaseChannel {
  return typeof value === "string" && (RELEASE_CHANNELS as readonly string[]).includes(value)
    ? (value as ReleaseChannel)
    : "cli";
}

function date(value: unknown): Date | null {
  if (typeof value === "number" && Number.isFinite(value)) return new Date(value);
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  return null;
}

/** Mapea el payload de un snapshot de release a las columnas de `releases`. */
export function projectionFromSnapshot(snapshot: SnapshotLike): ReleaseProjection {
  const fields = snapshot.fields ?? {};
  const version = text(fields.version) ?? text(snapshot.version) ?? text(snapshot.externalKey);

  return {
    version: version ?? "sin versión",
    channel: channel(fields.channel),
    publishedAt: date(snapshot.publishedAt),
    notesUrl: text(snapshot.canonicalUrl) ?? null,
    highlights: text(snapshot.summary) ? { summary: text(snapshot.summary) } : null,
  };
}

export interface ProjectReleasesOptions {
  platformId?: string | undefined;
  entityType?: string | undefined;
}

interface LatestPayloadRow {
  entityId: string;
  payload: unknown;
}

/** Upsert idempotente de `releases` para las entidades de release. */
export async function projectReleases(
  db: Db,
  options: ProjectReleasesOptions = {},
): Promise<{ projected: number }> {
  const { platformId, entityType = "release" } = options;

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

  const projections: { entityId: string; projection: ReleaseProjection }[] = [];
  for (const entityId of entityIds) {
    const rawPayload = payloadByEntity.get(entityId);
    if (!rawPayload) continue;
    const payload =
      typeof rawPayload === "string"
        ? (JSON.parse(rawPayload) as SnapshotLike)
        : (rawPayload as SnapshotLike);
    projections.push({ entityId, projection: projectionFromSnapshot(payload) });
  }

  const existingByEntity = new Map<string, string>();
  const projectedEntityIds = projections.map((p) => p.entityId);
  for (const idChunk of chunks(projectedEntityIds)) {
    const rows = await db
      .select({ id: releases.id, entityId: releases.entityId })
      .from(releases)
      .where(inArray(releases.entityId, idChunk));
    for (const row of rows) {
      existingByEntity.set(row.entityId, row.id);
    }
  }

  const toInsert = projections.filter((p) => !existingByEntity.has(p.entityId));
  for (const group of chunks(toInsert)) {
    await db.insert(releases).values(
      group.map((p) => ({
        id: randomUUID(),
        entityId: p.entityId,
        version: p.projection.version,
        channel: p.projection.channel,
        publishedAt: p.projection.publishedAt,
        notesUrl: p.projection.notesUrl,
        highlights: p.projection.highlights,
      })),
    );
  }

  const toUpdate = projections.filter((p) => existingByEntity.has(p.entityId));
  for (const group of chunks(toUpdate)) {
    const bind = (value: unknown): string | number | null => {
      if (value === null || value === undefined) return null;
      if (value instanceof Date) return value.getTime();
      if (typeof value === "object") return JSON.stringify(value);
      return value as string | number;
    };
    const casesFor = (pick: (p: ReleaseProjection) => unknown) =>
      sql.join(
        group.map(
          (p) => sql`WHEN ${existingByEntity.get(p.entityId)} THEN ${bind(pick(p.projection))}`,
        ),
        sql` `,
      );
    const ids = group.map((p) => existingByEntity.get(p.entityId)!);
    await db
      .update(releases)
      .set({
        version: sql`CASE ${releases.id} ${casesFor((p) => p.version)} ELSE ${releases.version} END`,
        channel: sql`CASE ${releases.id} ${casesFor((p) => p.channel)} ELSE ${releases.channel} END`,
        publishedAt: sql`CASE ${releases.id} ${casesFor((p) => p.publishedAt)} ELSE ${releases.publishedAt} END`,
        notesUrl: sql`CASE ${releases.id} ${casesFor((p) => p.notesUrl)} ELSE ${releases.notesUrl} END`,
        highlights: sql`CASE ${releases.id} ${casesFor((p) => p.highlights)} ELSE ${releases.highlights} END`,
      })
      .where(inArray(releases.id, ids));
  }

  return { projected: projections.length };
}
