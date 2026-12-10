/**
 * Backup/restore de la base (F10-08).
 *
 *   npm run db:backup -- <archivo.json>                    exporta la base a JSON
 *   npm run db:restore -- <archivo.json> --force           reemplaza TODO el contenido
 *
 * Lee `TURSO_DATABASE_URL` / `TURSO_AUTH_TOKEN` de `.env.local`
 * (fallback `file:./.tmp/dev.db`). El archivo incluye `exportedAt`.
 * Restore borra primero todas las tablas en una transacción: sin `--force` no corre.
 * Verificado el 2026-12-10 contra dos bases archivo (round-trip en
 * `tests/unit/backup-restore.test.ts`).
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

import { createClient } from "@libsql/client";
import { config as loadEnv } from "dotenv";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";

import { exportBackup, parseBackup, restoreBackup } from "../src/lib/db/backup";
import * as schema from "../src/lib/db/schema";

async function openClient() {
  loadEnv({ path: ".env.local" });
  const url = process.env.TURSO_DATABASE_URL ?? "file:./.tmp/dev.db";
  if (url.startsWith("file:")) {
    mkdirSync(dirname(url.slice("file:".length)), { recursive: true });
  }
  const authToken = process.env.TURSO_AUTH_TOKEN;
  const client = createClient(authToken ? { url, authToken } : { url });
  const db = drizzle({ client, schema });
  await migrate(db, { migrationsFolder: "./drizzle" });
  return client;
}

function totalRows(counts: Record<string, number>): number {
  return Object.values(counts).reduce((sum, n) => sum + n, 0);
}

async function main() {
  const [command, file, ...flags] = process.argv.slice(2);
  if ((command !== "export" && command !== "restore") || !file) {
    console.error("Uso: db:backup -- <archivo.json> | db:restore -- <archivo.json> --force");
    process.exitCode = 1;
    return;
  }

  const client = await openClient();

  if (command === "export") {
    const backup = await exportBackup(client);
    writeFileSync(file, `${JSON.stringify(backup, null, 2)}\n`, "utf8");
    const counts = Object.fromEntries(
      Object.entries(backup.tables).map(([table, rows]) => [table, rows.length]),
    );
    console.log(
      `Backup OK (${backup.exportedAt}): ${totalRows(counts)} filas en ${file}`,
      JSON.stringify(counts),
    );
    return;
  }

  if (!flags.includes("--force")) {
    console.error("Restore: falta --force (reemplaza todo el contenido de la base).");
    process.exitCode = 1;
    return;
  }
  const backup = parseBackup(readFileSync(file, "utf8"));
  const counts = await restoreBackup(client, backup, { confirm: true });
  console.log(
    `Restore OK (backup del ${backup.exportedAt}): ${totalRows(counts)} filas restauradas.`,
    JSON.stringify(counts),
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
