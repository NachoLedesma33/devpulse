import { randomUUID } from "node:crypto";

import { and, desc, eq } from "drizzle-orm";

import type { Db } from "@/lib/db/client";
import {
  entities,
  releases,
  RELEASE_CHANNELS,
  type ReleaseChannel,
  snapshots,
} from "@/lib/db/schema";

/**
 * Proyección de `releases` desde el último snapshot de cada entidad (F6-01).
 *
 * Igual que `models`: `releases` es una vista materializada para consultas
 * rápidas y la fuente de verdad siguen siendo `entities` + `snapshots`.
 * Reprojectar no inventa datos: campo que la fuente no publica queda `null`.
 */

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

/** Upsert idempotente de `releases` para las entidades de release. */
export async function projectReleases(
  db: Db,
  options: ProjectReleasesOptions = {},
): Promise<{ projected: number }> {
  const { platformId, entityType = "release" } = options;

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
    const [existing] = await db
      .select({ id: releases.id })
      .from(releases)
      .where(eq(releases.entityId, entity.id))
      .limit(1);

    if (existing) {
      await db
        .update(releases)
        .set({
          version: projection.version,
          channel: projection.channel,
          publishedAt: projection.publishedAt,
          notesUrl: projection.notesUrl,
          highlights: projection.highlights,
        })
        .where(eq(releases.id, existing.id));
    } else {
      await db.insert(releases).values({
        id: randomUUID(),
        entityId: entity.id,
        version: projection.version,
        channel: projection.channel,
        publishedAt: projection.publishedAt,
        notesUrl: projection.notesUrl,
        highlights: projection.highlights,
      });
    }
    projected += 1;
  }

  return { projected };
}
