import { and, desc, eq } from "drizzle-orm";

import type { Db } from "./client";
import {
  changes,
  entities,
  models,
  releases,
  type Change,
  type Entity,
  type Model,
  type Release,
} from "./schema";

/**
 * Repositorios de lectura (F1-10): consultas tipadas por caso de uso.
 * Ningún componente arma SQL; todo pasa por estas funciones.
 */

export interface ListChangesOptions {
  limit?: number;
  entityId?: string;
  pinned?: boolean;
}

/** Cambios recientes, más nuevos primero. */
export async function listRecentChanges(
  db: Db,
  options: ListChangesOptions = {},
): Promise<Change[]> {
  const { limit = 20, entityId, pinned } = options;
  const filters = [];
  if (entityId) filters.push(eq(changes.entityId, entityId));
  if (pinned !== undefined) filters.push(eq(changes.pinned, pinned));

  return db
    .select()
    .from(changes)
    .where(filters.length > 0 ? and(...filters) : undefined)
    .orderBy(desc(changes.detectedAt))
    .limit(limit);
}

export async function getChange(db: Db, id: string): Promise<Change | undefined> {
  const [row] = await db.select().from(changes).where(eq(changes.id, id));
  return row;
}

export interface ListModelsOptions {
  provider?: string;
  limit?: number;
}

export async function listModels(db: Db, options: ListModelsOptions = {}): Promise<Model[]> {
  const { provider, limit = 100 } = options;
  const where = provider ? eq(models.provider, provider) : undefined;
  return db.select().from(models).where(where).orderBy(models.name).limit(limit);
}

export async function getModel(db: Db, id: string): Promise<Model | undefined> {
  const [row] = await db.select().from(models).where(eq(models.id, id));
  return row;
}

export interface ListReleasesOptions {
  entityId?: string;
  limit?: number;
}

/** Releases más recientes primero (los sin fecha van al final por NULL orden). */
export async function listReleases(db: Db, options: ListReleasesOptions = {}): Promise<Release[]> {
  const { entityId, limit = 50 } = options;
  const where = entityId ? eq(releases.entityId, entityId) : undefined;
  return db.select().from(releases).where(where).orderBy(desc(releases.publishedAt)).limit(limit);
}

export async function getEntity(db: Db, id: string): Promise<Entity | undefined> {
  const [row] = await db.select().from(entities).where(eq(entities.id, id));
  return row;
}

export async function getEntityByKey(
  db: Db,
  platformId: string,
  entityType: string,
  externalKey: string,
): Promise<Entity | undefined> {
  const [row] = await db
    .select()
    .from(entities)
    .where(
      and(
        eq(entities.platformId, platformId),
        eq(entities.entityType, entityType),
        eq(entities.externalKey, externalKey),
      ),
    );
  return row;
}
