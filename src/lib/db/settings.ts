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
export const SETTING_KEYS = ["retentionDays"] as const;
export type SettingKey = (typeof SETTING_KEYS)[number];

export const DEFAULT_RETENTION_DAYS: RetentionDays = 30;

export const retentionDaysSchema = z.union([z.literal(15), z.literal(30)]);

const SETTING_SCHEMAS = {
  retentionDays: retentionDaysSchema,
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
