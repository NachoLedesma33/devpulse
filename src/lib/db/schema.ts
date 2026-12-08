import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

/**
 * Convención de fechas de todo el esquema: `integer` epoch ms en UTC
 * (`timestamp_ms`). No mezclar con texto ISO (IMPLEMENTATION_PLAN §1.1).
 *
 * Esta tabla es la mínima para F1-01 (probar que el cliente migra y lee).
 * El esquema completo entra en F1-02.
 */
export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value", { mode: "json" }).$type<unknown>().notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export type Setting = typeof settings.$inferSelect;
export type NewSetting = typeof settings.$inferInsert;
