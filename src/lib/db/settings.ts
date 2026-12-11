import { eq } from "drizzle-orm";
import { z } from "zod";

import type { Db } from "./client";
import { settings, type Setting } from "./schema";
import type { RetentionDays } from "@/lib/retention/policy";

/**
 * Configuración no sensible editable desde Ajustes (F11-08).
 *
 * Allowlist cerrada: solo claves con schema propio se pueden leer/escribir.
 * Valor ausente ⇒ default explícito de la clave; valor inválido en DB ⇒ error
 * visible (nunca se cae al default en silencio).
 */
export const SETTING_KEYS = [
  "retentionDays",
  "notificationRecipient",
  "notificationFrequency",
  "notificationMinSeverity",
  "notificationMaxItems",
  "notificationPlatforms",
] as const;
export type SettingKey = (typeof SETTING_KEYS)[number];

export const DEFAULT_RETENTION_DAYS: RetentionDays = 30;

export const retentionDaysSchema = z.union([z.literal(15), z.literal(30)]);

export const notificationRecipientSchema = z.email();
export const notificationFrequencySchema = z.enum(["daily", "weekly", "off"]);
export type NotificationFrequency = z.infer<typeof notificationFrequencySchema>;

export const notificationMinSeveritySchema = z.enum(["critical", "high", "medium", "low", "info"]);
export type NotificationMinSeverity = z.infer<typeof notificationMinSeveritySchema>;

export const notificationMaxItemsSchema = z.number().int().min(1).max(100);

const PLATFORM_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const notificationPlatformsSchema = z
  .array(z.string().regex(PLATFORM_SLUG, "platformId debe ser un slug"))
  .max(50);

export interface NotificationSettings {
  recipient: string | null;
  frequency: NotificationFrequency;
  minSeverity: NotificationMinSeverity;
  maxItems: number;
  /** Slugs de plataforma a incluir; vacío = todas. */
  platforms: string[];
}

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  recipient: null,
  frequency: "weekly",
  minSeverity: "high",
  maxItems: 10,
  platforms: [],
};

const SETTING_SCHEMAS = {
  retentionDays: retentionDaysSchema,
  notificationRecipient: notificationRecipientSchema,
  notificationFrequency: notificationFrequencySchema,
  notificationMinSeverity: notificationMinSeveritySchema,
  notificationMaxItems: notificationMaxItemsSchema,
  notificationPlatforms: notificationPlatformsSchema,
} as const satisfies Record<SettingKey, z.ZodType>;

export function isSettingKey(value: unknown): value is SettingKey {
  return typeof value === "string" && (SETTING_KEYS as readonly string[]).includes(value);
}

export async function getSetting(db: Db, key: SettingKey): Promise<Setting | undefined> {
  const [row] = await db.select().from(settings).where(eq(settings.key, key));
  return row;
}

export async function setSetting<K extends SettingKey>(
  db: Db,
  key: K,
  value: unknown,
): Promise<Setting> {
  const parsed = SETTING_SCHEMAS[key].parse(value);
  const updatedAt = new Date();
  const [row] = await db
    .insert(settings)
    .values({ key, value: parsed, updatedAt })
    .onConflictDoUpdate({
      target: settings.key,
      set: { value: parsed, updatedAt },
    })
    .returning();
  if (!row) throw new Error(`No se pudo guardar el ajuste ${key}`);
  return row;
}

export async function getRetentionDays(db: Db): Promise<RetentionDays> {
  const row = await getSetting(db, "retentionDays");
  if (!row) return DEFAULT_RETENTION_DAYS;
  const parsed = retentionDaysSchema.safeParse(row.value);
  if (!parsed.success) {
    throw new Error(`Valor inválido para retentionDays en la base: ${JSON.stringify(row.value)}`);
  }
  return parsed.data;
}

async function readStored<T>(db: Db, key: SettingKey, schema: z.ZodType<T>): Promise<T | null> {
  const row = await getSetting(db, key);
  if (!row) return null;
  const parsed = schema.safeParse(row.value);
  if (!parsed.success) {
    throw new Error(`Valor inválido para ${key} en la base: ${JSON.stringify(row.value)}`);
  }
  return parsed.data;
}

/** Ajustes de notificación con defaults explícitos (F7-06); valor inválido en DB ⇒ error visible. */
export async function getNotificationSettings(db: Db): Promise<NotificationSettings> {
  const [recipient, frequency, minSeverity, maxItems, platforms] = await Promise.all([
    readStored(db, "notificationRecipient", notificationRecipientSchema),
    readStored(db, "notificationFrequency", notificationFrequencySchema),
    readStored(db, "notificationMinSeverity", notificationMinSeveritySchema),
    readStored(db, "notificationMaxItems", notificationMaxItemsSchema),
    readStored(db, "notificationPlatforms", notificationPlatformsSchema),
  ]);
  return {
    recipient: recipient ?? DEFAULT_NOTIFICATION_SETTINGS.recipient,
    frequency: frequency ?? DEFAULT_NOTIFICATION_SETTINGS.frequency,
    minSeverity: minSeverity ?? DEFAULT_NOTIFICATION_SETTINGS.minSeverity,
    maxItems: maxItems ?? DEFAULT_NOTIFICATION_SETTINGS.maxItems,
    platforms: platforms ?? DEFAULT_NOTIFICATION_SETTINGS.platforms,
  };
}

/** Guarda parcial: valida cada clave presente contra su schema (F7-06). `null`/ausente no toca la clave. */
export async function setNotificationSettings(
  db: Db,
  partial: Partial<NotificationSettings>,
): Promise<NotificationSettings> {
  if (partial.recipient != null) {
    await setSetting(db, "notificationRecipient", partial.recipient);
  }
  if (partial.frequency !== undefined) {
    await setSetting(db, "notificationFrequency", partial.frequency);
  }
  if (partial.minSeverity !== undefined) {
    await setSetting(db, "notificationMinSeverity", partial.minSeverity);
  }
  if (partial.maxItems !== undefined) {
    await setSetting(db, "notificationMaxItems", partial.maxItems);
  }
  if (partial.platforms !== undefined) {
    await setSetting(db, "notificationPlatforms", partial.platforms);
  }
  return getNotificationSettings(db);
}
