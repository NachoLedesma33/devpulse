import { eq } from "drizzle-orm";

import type { Db } from "@/lib/db/client";
import { sources, type Source } from "@/lib/db/schema";
import {
  sourceCreateSchema,
  sourceUpdateSchema,
  type SourceCreateInput,
  type SourceUpdateInput,
} from "@/lib/validation/source";

/**
 * CRUD de fuentes para el dashboard (F1-05). Todas las entradas pasan por Zod:
 * `kind` debe ser del conjunto cerrado y `url` debe ser absoluta.
 */
export async function createSource(db: Db, input: SourceCreateInput): Promise<Source> {
  const data = sourceCreateSchema.parse(input);
  const [row] = await db.insert(sources).values(data).returning();
  if (!row) throw new Error("No se pudo crear la fuente");
  return row;
}

export async function updateSource(db: Db, id: string, patch: SourceUpdateInput): Promise<Source> {
  const data = sourceUpdateSchema.parse(patch);
  if (Object.keys(data).length === 0) {
    throw new Error("Patch vacío: nada para actualizar");
  }
  const [row] = await db.update(sources).set(data).where(eq(sources.id, id)).returning();
  if (!row) throw new Error(`Fuente no encontrada: ${id}`);
  return row;
}

export async function disableSource(db: Db, id: string): Promise<Source> {
  return updateSource(db, id, { enabled: false });
}

export async function getSource(db: Db, id: string): Promise<Source | undefined> {
  const [row] = await db.select().from(sources).where(eq(sources.id, id));
  return row;
}

export async function listSources(
  db: Db,
  options: { enabledOnly?: boolean } = {},
): Promise<Source[]> {
  const query = db.select().from(sources);
  if (options.enabledOnly) {
    return query.where(eq(sources.enabled, true));
  }
  return query;
}
