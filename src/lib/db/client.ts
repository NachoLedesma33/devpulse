import "server-only";

import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";

import * as schema from "./schema";

/**
 * Crea un cliente libSQL + instancia Drizzle.
 * `url` es `file:…` en dev/test y `libsql://…` en producción (ADR-002).
 * `authToken` solo aplica a la base remota de Turso.
 */
export function createDb(url: string, authToken?: string) {
  const client = createClient(authToken ? { url, authToken } : { url });
  const db = drizzle({ client, schema });
  return { client, db };
}

export type Db = ReturnType<typeof createDb>["db"];

let cached: Db | undefined;

/** Instancia perezosa para el runtime de la app (lee `process.env`). */
export function getDb(): Db {
  if (!cached) {
    const url = process.env.TURSO_DATABASE_URL;
    if (!url) {
      throw new Error("TURSO_DATABASE_URL no está definida (ver .env.example).");
    }
    cached = createDb(url, process.env.TURSO_AUTH_TOKEN || undefined).db;
  }
  return cached;
}
