import { and, desc, eq, gte, like, lt, lte, ne, or, sql } from "drizzle-orm";

import type { Db } from "./client";
import {
  changes,
  entities,
  models,
  platforms,
  promotions,
  releases,
  runs,
  snapshots,
  sources,
  type Change,
  type ChangeType,
  type Entity,
  type Model,
  type Platform,
  type Promotion,
  type Release,
  type Run,
  type Severity,
  type Snapshot,
  type Source,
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

export interface ModelFilters {
  provider?: string | undefined;
  freeState?: "free" | "paid" | "unknown" | undefined;
  /** Contexto mínimo, en tokens. */
  minContext?: number | undefined;
  limit?: number | undefined;
}

export interface ModelWithEntity {
  model: Model;
  entity: Entity;
}

/** Catálogo de modelos con filtros y su entidad (para link a la fuente). */
export async function searchModels(db: Db, filters: ModelFilters = {}): Promise<ModelWithEntity[]> {
  const { provider, freeState, minContext, limit = 100 } = filters;
  const where = [];
  if (provider) where.push(eq(models.provider, provider));
  if (freeState) where.push(eq(models.freeState, freeState));
  if (minContext !== undefined) where.push(gte(models.contextWindow, minContext));

  return db
    .select({ model: models, entity: entities })
    .from(models)
    .innerJoin(entities, eq(models.entityId, entities.id))
    .where(where.length > 0 ? and(...where) : undefined)
    .orderBy(models.provider, models.name)
    .limit(limit);
}

/** Proveedores presentes en el catálogo, para poblar los filtros. */
export async function listModelProviders(db: Db): Promise<string[]> {
  const rows = await db
    .selectDistinct({ provider: models.provider })
    .from(models)
    .orderBy(models.provider);
  return rows.map((row) => row.provider);
}

export interface ModelOption {
  id: string;
  name: string;
  provider: string;
}

/** Opciones livianas para el comparador (F5-05). */
export async function listModelOptions(db: Db, limit = 1000): Promise<ModelOption[]> {
  return db
    .select({ id: models.id, name: models.name, provider: models.provider })
    .from(models)
    .orderBy(models.provider, models.name)
    .limit(limit);
}

export interface ModelLifecycleEntry {
  model: Model;
  entity: Entity;
  detectedAt: Date | null;
}

export interface ModelLifecycle {
  added: ModelLifecycleEntry[];
  removed: ModelLifecycleEntry[];
  restored: ModelLifecycleEntry[];
  deprecated: ModelLifecycleEntry[];
  possibleRetirement: ModelLifecycleEntry[];
}

function dedupeLifecycle(entries: ModelLifecycleEntry[]): ModelLifecycleEntry[] {
  const seen = new Set<string>();
  return entries.filter(({ entity }) => {
    if (seen.has(entity.id)) return false;
    seen.add(entity.id);
    return true;
  });
}

async function listLifecycleByChange(
  db: Db,
  changeType: ChangeType,
  limit: number,
): Promise<ModelLifecycleEntry[]> {
  const rows = await db
    .select({ model: models, entity: entities, detectedAt: changes.detectedAt })
    .from(changes)
    .innerJoin(entities, eq(changes.entityId, entities.id))
    .innerJoin(models, eq(models.entityId, entities.id))
    .where(and(eq(changes.changeType, changeType), eq(entities.entityType, "model")))
    .orderBy(desc(changes.detectedAt))
    .limit(limit);
  return dedupeLifecycle(rows);
}

function retirementStatusOf(capabilities: Model["capabilities"]): string | null {
  const retirement = capabilities?.retirement;
  if (!retirement || typeof retirement !== "object") return null;
  const status = (retirement as Record<string, unknown>).status;
  return typeof status === "string" ? status : null;
}

/**
 * Ciclo de vida del catálogo para `/models`: ingresos, retiros y
 * relanzamientos salen del feed de cambios; deprecados y posible retiro
 * salen del estado proyectado vigente.
 */
export async function listModelLifecycle(
  db: Db,
  options: { limitPerSection?: number } = {},
): Promise<ModelLifecycle> {
  const limit = options.limitPerSection ?? 10;
  const [added, removed, restored, allModels] = await Promise.all([
    listLifecycleByChange(db, "CREATED", limit),
    listLifecycleByChange(db, "REMOVED", limit),
    listLifecycleByChange(db, "RESTORED", limit),
    db
      .select({ model: models, entity: entities })
      .from(models)
      .innerJoin(entities, eq(models.entityId, entities.id))
      .orderBy(models.provider, models.name),
  ]);

  const toEntry = (row: ModelWithEntity): ModelLifecycleEntry => ({
    model: row.model,
    entity: row.entity,
    detectedAt: null,
  });

  return {
    added,
    removed,
    restored,
    deprecated: allModels
      .filter(({ model }) => model.capabilities?.deprecated === true)
      .slice(0, limit)
      .map(toEntry),
    possibleRetirement: allModels
      .filter(({ model }) => retirementStatusOf(model.capabilities) === "possible")
      .slice(0, limit)
      .map(toEntry),
  };
}

/** Modelo + entidad para la vista de historial (F5-03). */
export async function getModelWithEntity(db: Db, id: string): Promise<ModelWithEntity | undefined> {
  const [row] = await db
    .select({ model: models, entity: entities })
    .from(models)
    .innerJoin(entities, eq(models.entityId, entities.id))
    .where(eq(models.id, id));
  return row;
}

/** Snapshots de una entidad, del más viejo al más nuevo. */
export async function listEntitySnapshots(
  db: Db,
  entityId: string,
): Promise<{ capturedAt: Date; payload: unknown }[]> {
  return db
    .select({ capturedAt: snapshots.capturedAt, payload: snapshots.payload })
    .from(snapshots)
    .where(eq(snapshots.entityId, entityId))
    .orderBy(snapshots.capturedAt);
}

export interface PromotionWithEntity {
  promotion: Promotion;
  entity: Entity;
  /** Modelo asociado, si la entidad es un modelo del catálogo. */
  model: Model | undefined;
}

/** Promociones registradas con la entidad a la que pertenecen (F5-04). */
export async function listPromotions(
  db: Db,
  options: { limit?: number } = {},
): Promise<PromotionWithEntity[]> {
  const { limit = 100 } = options;
  const rows = await db
    .select({ promotion: promotions, entity: entities, model: models })
    .from(promotions)
    .innerJoin(entities, eq(promotions.entityId, entities.id))
    .leftJoin(models, eq(models.entityId, entities.id))
    .orderBy(desc(promotions.startsAt), promotions.id)
    .limit(limit);
  return rows.map((row) => ({
    promotion: row.promotion,
    entity: row.entity,
    model: row.model ?? undefined,
  }));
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

export interface ReleaseWithPlatform {
  release: Release;
  entity: Entity;
  platformName: string;
} /** Releases con su plataforma, más recientes primero (F6-02, F6-04). */
export async function listReleasesWithPlatform(
  db: Db,
  options: { limit?: number; query?: string } = {},
): Promise<ReleaseWithPlatform[]> {
  const { limit = 120, query } = options;
  const needle = query?.trim().toLocaleLowerCase("es");
  const filters = [];
  if (needle) {
    filters.push(
      or(
        sql`instr(lower(${releases.version}), ${needle}) > 0`,
        sql`instr(lower(coalesce(${releases.highlights}, '')), ${needle}) > 0`,
      ),
    );
  }
  const rows = await db
    .select({ release: releases, entity: entities, platformName: platforms.name })
    .from(releases)
    .innerJoin(entities, eq(releases.entityId, entities.id))
    .innerJoin(platforms, eq(entities.platformId, platforms.id))
    .where(filters.length > 0 ? and(...filters) : undefined)
    .orderBy(desc(releases.publishedAt), desc(releases.version))
    .limit(limit);
  return rows.map((row) => ({
    release: row.release,
    entity: row.entity,
    platformName: row.platformName,
  }));
}

export interface ReleaseWithEntity {
  release: Release;
  entity: Entity;
}

/** Release + entidad por id (F6-03). */
export async function getReleaseWithEntity(
  db: Db,
  id: string,
): Promise<ReleaseWithEntity | undefined> {
  const [row] = await db
    .select({ release: releases, entity: entities })
    .from(releases)
    .innerJoin(entities, eq(releases.entityId, entities.id))
    .where(eq(releases.id, id));
  return row ?? undefined;
}

/** Release inmediatamente anterior de la misma plataforma (F6-03). */
export async function getPreviousRelease(
  db: Db,
  params: { platformId: string; publishedAt: Date | null; excludeId: string },
): Promise<ReleaseWithEntity | undefined> {
  const { platformId, publishedAt, excludeId } = params;
  if (!publishedAt) return undefined;
  const [row] = await db
    .select({ release: releases, entity: entities })
    .from(releases)
    .innerJoin(entities, eq(releases.entityId, entities.id))
    .where(
      and(
        eq(entities.platformId, platformId),
        lt(releases.publishedAt, publishedAt),
        ne(releases.id, excludeId),
      ),
    )
    .orderBy(desc(releases.publishedAt))
    .limit(1);
  return row ?? undefined;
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

export interface EntityFilters {
  platformId?: string | undefined;
  entityType?: string | undefined;
  query?: string | undefined;
  limit?: number | undefined;
  offset?: number | undefined;
}

export interface EntityWithPlatform {
  entity: Entity;
  platform: Platform;
}

export async function searchEntities(
  db: Db,
  filters: EntityFilters = {},
): Promise<EntityWithPlatform[]> {
  const { platformId, entityType, query, limit = 50, offset = 0 } = filters;
  const where = [];
  if (platformId) where.push(eq(entities.platformId, platformId));
  if (entityType) where.push(eq(entities.entityType, entityType));
  if (query?.trim()) where.push(like(entities.externalKey, `%${query.trim()}%`));

  return db
    .select({ entity: entities, platform: platforms })
    .from(entities)
    .innerJoin(platforms, eq(entities.platformId, platforms.id))
    .where(where.length > 0 ? and(...where) : undefined)
    .orderBy(desc(entities.lastSeenAt))
    .limit(limit)
    .offset(offset);
}

export async function listEntityTypes(db: Db): Promise<string[]> {
  const rows = await db
    .selectDistinct({ entityType: entities.entityType })
    .from(entities)
    .orderBy(entities.entityType);
  return rows.map((row) => row.entityType);
}

export interface ChangeFilters {
  platformId?: string | undefined;
  entityId?: string | undefined;
  changeType?: ChangeType | undefined;
  severity?: Severity | undefined;
  /** Desde (epoch ms, inclusive). */
  from?: number | undefined;
  /** Hasta (epoch ms, inclusive). */
  to?: number | undefined;
  /** Texto libre: entidad, resumen o hecho (case-insensitive). */
  q?: string | undefined;
  limit?: number | undefined;
  /** Saltar N filas tras ordenar (paginación «cargar más»). */
  offset?: number | undefined;
}

export interface ChangeWithEntity {
  change: Change;
  entity: Entity;
}

/** Feed con filtros (F4-04): plataforma, tipo, severidad, fechas y texto libre `q`. */
export async function searchChanges(
  db: Db,
  filters: ChangeFilters = {},
): Promise<ChangeWithEntity[]> {
  const {
    platformId,
    entityId,
    changeType,
    severity,
    from,
    to,
    q,
    limit = 50,
    offset = 0,
  } = filters;
  const where = [];
  if (platformId) where.push(eq(entities.platformId, platformId));
  if (entityId) where.push(eq(changes.entityId, entityId));
  if (changeType) where.push(eq(changes.changeType, changeType));
  if (severity) where.push(eq(changes.severity, severity));
  if (from !== undefined) where.push(gte(changes.detectedAt, new Date(from)));
  if (to !== undefined) where.push(lte(changes.detectedAt, new Date(to)));
  const query = q?.trim();
  if (query) {
    const pattern = `%${query}%`;
    const textMatch = or(
      like(entities.externalKey, pattern),
      like(changes.summary, pattern),
      like(changes.hecho, pattern),
    );
    if (textMatch) where.push(textMatch);
  }

  return db
    .select({ change: changes, entity: entities })
    .from(changes)
    .innerJoin(entities, eq(changes.entityId, entities.id))
    .where(where.length > 0 ? and(...where) : undefined)
    .orderBy(desc(changes.detectedAt))
    .limit(limit)
    .offset(Math.max(0, offset));
}

/** Plataformas para poblar los filtros del feed. */
export async function listPlatforms(db: Db): Promise<Platform[]> {
  return db.select().from(platforms).orderBy(platforms.id);
}

export interface ChangeDetail {
  change: Change;
  entity: Entity;
  snapshot: Snapshot | undefined;
}

/** Detalle de un cambio con su entidad y snapshot de origen (F4-05). */
export async function getChangeDetail(db: Db, id: string): Promise<ChangeDetail | undefined> {
  const [row] = await db
    .select({ change: changes, entity: entities })
    .from(changes)
    .innerJoin(entities, eq(changes.entityId, entities.id))
    .where(eq(changes.id, id));
  if (!row) return undefined;

  const [snapshot] = await db
    .select()
    .from(snapshots)
    .where(eq(snapshots.id, row.change.snapshotId));
  return { ...row, snapshot };
}

export interface SourceWithPlatform {
  source: Source;
  platform: Platform;
}

export async function listSourcesWithPlatform(db: Db): Promise<SourceWithPlatform[]> {
  return db
    .select({ source: sources, platform: platforms })
    .from(sources)
    .innerJoin(platforms, eq(sources.platformId, platforms.id))
    .orderBy(sources.id);
}

export interface ListRecentRunsOptions {
  job?: string;
  limit?: number;
}

export async function listRecentRuns(db: Db, options: ListRecentRunsOptions = {}): Promise<Run[]> {
  const { job, limit = 20 } = options;
  return db
    .select()
    .from(runs)
    .where(job ? eq(runs.job, job) : undefined)
    .orderBy(desc(runs.startedAt))
    .limit(limit);
}

export async function getLatestSourceRun(db: Db, sourceId: string): Promise<Run | undefined> {
  const [row] = await db
    .select()
    .from(runs)
    .where(eq(runs.job, `collect:${sourceId}`))
    .orderBy(desc(runs.startedAt))
    .limit(1);
  return row;
}
