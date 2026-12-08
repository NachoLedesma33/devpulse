import { z } from "zod";

import { SOURCE_KINDS } from "@/lib/db/schema";

/** Slug de fuente: minúsculas, números y guiones. */
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Entrada de creación de fuente. El `kind` se valida contra el conjunto cerrado
 * del SDD (SOURCE_KINDS) y la `url` debe ser absoluta.
 */
export const sourceCreateSchema = z.object({
  id: z.string().regex(SLUG, "id debe ser un slug (minusculas, numeros, guiones)"),
  platformId: z.string().min(1, "platformId requerido"),
  kind: z.enum(SOURCE_KINDS),
  url: z.url({ error: "url invalida" }),
  intervalMinutes: z.number().int().min(5).max(1440),
  enabled: z.boolean().optional(),
  config: z.record(z.string(), z.unknown()).optional(),
});

export type SourceCreateInput = z.infer<typeof sourceCreateSchema>;

/** Edición parcial: no se cambia el `id`. */
export const sourceUpdateSchema = sourceCreateSchema.omit({ id: true }).partial();

export type SourceUpdateInput = z.infer<typeof sourceUpdateSchema>;
