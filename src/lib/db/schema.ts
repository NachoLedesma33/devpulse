import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import type { Db } from "@/lib/db/client";

/**
 * Esquema completo (IMPLEMENTATION_PLAN §1.1, SDD §4/§6/§7/§8).
 *
 * Convenciones de todo el esquema:
 * - Fechas: `integer` epoch ms UTC (`timestamp_ms`). No se mezcla con texto ISO.
 * - Dinero: `text` normalizado (`"3.00"`) + `currency`. Nunca `float` para dinero.
 * - JSON: `text({ mode: "json" })` con `$type` explícito.
 * - Estados: `text` con `check` cuando el SDD define un conjunto cerrado.
 * - IDs: `text` (UUID generado por el código que inserta).
 */

const epochMs = (name: string) => integer(name, { mode: "timestamp_ms" });
const bool = (name: string) => integer(name, { mode: "boolean" });

export const CHANGE_TYPES = [
  "CREATED",
  "UPDATED",
  "REMOVED",
  "RESTORED",
  "PRICE_CHANGED",
  "LIMIT_CHANGED",
  "AVAILABILITY_CHANGED",
  "PROMOTION_STARTED",
  "PROMOTION_EXTENDED",
  "PROMOTION_ENDED",
  "VERSION_RELEASED",
  "FEATURE_ADDED",
  "FEATURE_REMOVED",
  "SECURITY_ADVISORY",
] as const;
export type ChangeType = (typeof CHANGE_TYPES)[number];

export const SEVERITIES = ["critical", "high", "medium", "low", "info"] as const;
export type Severity = (typeof SEVERITIES)[number];

export const SOURCE_KINDS = ["github_release", "rss", "html", "model_catalog", "pricing"] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

export const PROMOTION_STATUSES = [
  "upcoming",
  "active",
  "extended",
  "expired",
  "cancelled",
  "unknown",
] as const;
export type PromotionStatus = (typeof PROMOTION_STATUSES)[number];

export const RELEASE_CHANNELS = ["desktop", "cli", "tui", "sdk", "api"] as const;
export type ReleaseChannel = (typeof RELEASE_CHANNELS)[number];

const inList = (values: readonly string[]) =>
  sql.raw(`(${values.map((v) => `'${v}'`).join(", ")})`);

/** Catálogo estable de plataformas/proveedores. */
export const platforms = sqliteTable("platforms", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  kind: text("kind").notNull(),
  homepageUrl: text("homepage_url"),
});

/** Fuente monitoreada (una por adaptador). */
export const sources = sqliteTable(
  "sources",
  {
    id: text("id").primaryKey(), // slug
    platformId: text("platform_id")
      .notNull()
      .references(() => platforms.id),
    kind: text("kind").notNull(),
    url: text("url").notNull(),
    intervalMinutes: integer("interval_minutes").notNull().default(30),
    enabled: bool("enabled").notNull().default(true),
    etag: text("etag"),
    lastModified: text("last_modified"),
    lastSuccessAt: epochMs("last_success_at"),
    lastStatus: text("last_status"),
    config: text("config", { mode: "json" }).$type<Record<string, unknown>>(),
  },
  (t) => [
    check("sources_kind_check", sql`${t.kind} IN ${inList(SOURCE_KINDS)}`),
    index("sources_platform_idx").on(t.platformId),
  ],
);

/** Entidad estable que produce snapshots y cambios. */
export const entities = sqliteTable(
  "entities",
  {
    id: text("id").primaryKey(),
    platformId: text("platform_id")
      .notNull()
      .references(() => platforms.id),
    sourceId: text("source_id")
      .notNull()
      .references(() => sources.id),
    entityType: text("entity_type").notNull(),
    externalKey: text("external_key").notNull(),
    canonicalUrl: text("canonical_url"),
    firstSeenAt: epochMs("first_seen_at").notNull(),
    lastSeenAt: epochMs("last_seen_at").notNull(),
    state: text("state"),
    matchedRule: text("matched_rule").references(() => rules.id),
  },
  (t) => [
    uniqueIndex("entities_unique_idx").on(t.platformId, t.entityType, t.externalKey),
    index("entities_source_idx").on(t.sourceId),
  ],
);

/** Captura normalizada de una entidad en un instante. */
export const snapshots = sqliteTable(
  "snapshots",
  {
    id: text("id").primaryKey(),
    entityId: text("entity_id")
      .notNull()
      .references(() => entities.id),
    capturedAt: epochMs("captured_at").notNull(),
    contentHash: text("content_hash").notNull(),
    payload: text("payload", { mode: "json" }).$type<unknown>().notNull(),
    sourceUrl: text("source_url"),
    httpStatus: integer("http_status"),
  },
  (t) => [index("snapshots_entity_captured_idx").on(t.entityId, t.capturedAt)],
);

/** Cambio detectado entre snapshots (con deduplicación). */
export const changes = sqliteTable(
  "changes",
  {
    id: text("id").primaryKey(),
    entityId: text("entity_id")
      .notNull()
      .references(() => entities.id),
    snapshotId: text("snapshot_id")
      .notNull()
      .references(() => snapshots.id),
    previousSnapshotId: text("previous_snapshot_id").references(() => snapshots.id),
    changeType: text("change_type").notNull(),
    severity: text("severity").notNull(),
    matchedRule: text("matched_rule"),
    confidence: integer("confidence"),
    hecho: text("hecho"),
    interpretacion: text("interpretacion"),
    hipotesis: text("hipotesis"),
    detectedAt: epochMs("detected_at").notNull(),
    summary: text("summary"),
    changedFields: text("changed_fields", { mode: "json" }).$type<Record<string, unknown>>(),
    evidenceUrl: text("evidence_url"),
    dedupeKey: text("dedupe_key").notNull().unique(),
    pinned: bool("pinned").notNull().default(false),
  },
  (t) => [
    check("changes_change_type_check", sql`${t.changeType} IN ${inList(CHANGE_TYPES)}`),
    check("changes_severity_check", sql`${t.severity} IN ${inList(SEVERITIES)}`),
    index("changes_detected_idx").on(t.detectedAt),
    index("changes_entity_idx").on(t.entityId),
  ],
);

/** Proyección vigente de un modelo de IA. */
export const models = sqliteTable(
  "models",
  {
    id: text("id").primaryKey(),
    entityId: text("entity_id")
      .notNull()
      .unique()
      .references(() => entities.id),
    name: text("name").notNull(),
    provider: text("provider").notNull(),
    inputPrice: text("input_price"),
    outputPrice: text("output_price"),
    currency: text("currency"),
    contextWindow: integer("context_window"),
    capabilities: text("capabilities", { mode: "json" }).$type<Record<string, unknown>>(),
    freeState: text("free_state"),
    availability: text("availability"),
    firstSeenAt: epochMs("first_seen_at").notNull(),
    lastUpdatedAt: epochMs("last_updated_at").notNull(),
  },
  (t) => [index("models_provider_idx").on(t.provider)],
);

/** Promoción de una entidad (precios, límites, disponibilidad). */
export const promotions = sqliteTable(
  "promotions",
  {
    id: text("id").primaryKey(),
    entityId: text("entity_id")
      .notNull()
      .references(() => entities.id),
    status: text("status").notNull(),
    startsAt: epochMs("starts_at"),
    endsAt: epochMs("ends_at"),
    conditions: text("conditions"),
    sourceUrl: text("source_url"),
  },
  (t) => [
    check("promotions_status_check", sql`${t.status} IN ${inList(PROMOTION_STATUSES)}`),
    index("promotions_entity_idx").on(t.entityId),
  ],
);

/** Release/versión publicada. */
export const releases = sqliteTable(
  "releases",
  {
    id: text("id").primaryKey(),
    entityId: text("entity_id")
      .notNull()
      .references(() => entities.id),
    version: text("version").notNull(),
    channel: text("channel").notNull(),
    publishedAt: epochMs("published_at"),
    notesUrl: text("notes_url"),
    highlights: text("highlights", { mode: "json" }).$type<unknown>(),
  },
  (t) => [
    check("releases_channel_check", sql`${t.channel} IN ${inList(RELEASE_CHANNELS)}`),
    index("releases_entity_idx").on(t.entityId),
  ],
);

/** Registro de ejecuciones (idempotencia por slot). */
export const runs = sqliteTable(
  "runs",
  {
    id: text("id").primaryKey(),
    job: text("job").notNull(),
    slotKey: text("slot_key").notNull(),
    startedAt: epochMs("started_at").notNull(),
    finishedAt: epochMs("finished_at"),
    status: text("status").notNull(),
    itemsFetched: integer("items_fetched").notNull().default(0),
    changesDetected: integer("changes_detected").notNull().default(0),
    errorCode: text("error_code"),
    errorMessage: text("error_message"),
  },
  (t) => [uniqueIndex("runs_job_slot_idx").on(t.job, t.slotKey)],
);

/** Configuración no sensible del sistema. */
export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value", { mode: "json" }).$type<unknown>().notNull(),
  updatedAt: epochMs("updated_at").notNull(),
});

/** Notificaciones agrupadas por período. */
export const notifications = sqliteTable(
  "notifications",
  {
    id: text("id").primaryKey(),
    channel: text("channel").notNull(),
    periodStart: epochMs("period_start").notNull(),
    periodEnd: epochMs("period_end").notNull(),
    status: text("status").notNull(),
    sentAt: epochMs("sent_at"),
    itemCount: integer("item_count").notNull().default(0),
    providerMessageId: text("provider_message_id"),
    errorCode: text("error_code"),
  },
  (t) => [uniqueIndex("notifications_channel_period_idx").on(t.channel, t.periodStart)],
);

export type Platform = typeof platforms.$inferSelect;
export type NewPlatform = typeof platforms.$inferInsert;
export type Source = typeof sources.$inferSelect;
export type NewSource = typeof sources.$inferInsert;
export type Entity = typeof entities.$inferSelect;
export type NewEntity = typeof entities.$inferInsert;
export type Snapshot = typeof snapshots.$inferSelect;
export type NewSnapshot = typeof snapshots.$inferInsert;
export type Change = typeof changes.$inferSelect;
export type NewChange = typeof changes.$inferInsert;
export type Model = typeof models.$inferSelect;
export type NewModel = typeof models.$inferInsert;
export type Promotion = typeof promotions.$inferSelect;
export type NewPromotion = typeof promotions.$inferInsert;
export type Release = typeof releases.$inferSelect;
export type NewRelease = typeof releases.$inferInsert;
export type Run = typeof runs.$inferSelect;
export type NewRun = typeof runs.$inferInsert;
export type Setting = typeof settings.$inferSelect;
export type NewSetting = typeof settings.$inferInsert;
export type Notification = typeof notifications.$inferSelect;
export type NewNotification = typeof notifications.$inferInsert;

/** Rules for model classification (F9-01). */
export const rules = sqliteTable("rules", {
  id: text("id").primaryKey(),
  condition: text("condition").notNull(),
  severity: text("severity").notNull(),
  explanation: text("explanation").notNull(),
  test_case: text("test_case").notNull(),
  version: text("version").notNull().default("1.0.0"),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
});

/** Versionadas v1.0.0 de las reglas de clasificación. */
export const V1_RULES: NewRule[] = [
  {
    id: "rule-001",
    condition: '{"minSeverity": "high", "maxItems": 10}',
    severity: "high",
    explanation: "Muestra los ítems de severity alta o crítica, hasta un máximo de 10",
    test_case:
      '{"items": [{"severity":"critical"},{"severity":"high"},{"severity":"medium"}], "expected": 2}',
    version: "1.0.0",
    active: true,
  },
  {
    id: "rule-002",
    condition: '{"minSeverity": "medium", "categories": ["security"]}',
    severity: "medium",
    explanation: "Filtra ítems de severity media que pertenezca a la categoría security",
    test_case:
      '{"items": [{"severity":"medium","category":"security"},{"severity":"low"}], "expected": 1}',
    version: "1.0.0",
    active: true,
  },
];

/** Inserta las reglas v1 si no existen (idempotente). */
export async function seedRules(db: Db): Promise<void> {
  await db.transaction(async (tx) => {
    for (const rule of V1_RULES) {
      await tx.insert(rules).values(rule).onConflictDoNothing({ target: rules.id });
    }
  });
}

/** Tipos de regla. */
export type Rule = typeof rules.$inferSelect;
export type NewRule = typeof rules.$inferInsert;
