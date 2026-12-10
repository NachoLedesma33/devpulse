import type { Client, InStatement, Value } from "@libsql/client";

export const BACKUP_VERSION = 1;

export const BACKUP_TABLES = [
  "platforms",
  "rules",
  "sources",
  "entities",
  "snapshots",
  "changes",
  "models",
  "promotions",
  "releases",
  "runs",
  "settings",
  "notifications",
] as const;

export type BackupTable = (typeof BACKUP_TABLES)[number];
export type BackupRowValue = string | number | null;
export type BackupRow = Record<string, BackupRowValue>;

export interface DatabaseBackup {
  version: typeof BACKUP_VERSION;
  exportedAt: string;
  tables: Record<BackupTable, BackupRow[]>;
}

const IDENTIFIER = /^[a-z_][a-z0-9_]*$/;

function toBackupValue(table: BackupTable, column: string, value: Value): BackupRowValue {
  if (value === null || typeof value === "string" || typeof value === "number") return value;
  if (typeof value === "bigint") return Number(value);
  throw new Error(`Backup: valor no soportado en ${table}.${column} (blob).`);
}

export async function exportBackup(
  client: Client,
  now: Date = new Date(),
): Promise<DatabaseBackup> {
  const tables = {} as Record<BackupTable, BackupRow[]>;
  for (const table of BACKUP_TABLES) {
    const rs = await client.execute(`SELECT * FROM "${table}"`);
    tables[table] = rs.rows.map((row) => {
      const out: BackupRow = {};
      for (const column of rs.columns) {
        if (!IDENTIFIER.test(column)) {
          throw new Error(`Backup: columna inválida ${table}.${column}.`);
        }
        const cell = row[column];
        if (cell === undefined) {
          throw new Error(`Backup: valor ausente en ${table}.${column}.`);
        }
        out[column] = toBackupValue(table, column, cell);
      }
      return out;
    });
  }
  return { version: BACKUP_VERSION, exportedAt: now.toISOString(), tables };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseRow(table: BackupTable, value: unknown, index: number): BackupRow {
  if (!isRecord(value)) {
    throw new Error(`Backup: fila inválida en ${table}[${index}].`);
  }
  const row: BackupRow = {};
  for (const [column, cell] of Object.entries(value)) {
    if (!IDENTIFIER.test(column)) {
      throw new Error(`Backup: columna inválida ${table}.${column}.`);
    }
    if (cell === null || typeof cell === "string" || typeof cell === "number") {
      row[column] = cell;
    } else {
      throw new Error(`Backup: valor inválido en ${table}.${column}.`);
    }
  }
  if (Object.keys(row).length === 0) {
    throw new Error(`Backup: fila sin columnas en ${table}[${index}].`);
  }
  return row;
}

export function parseBackup(text: string): DatabaseBackup {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("Backup: JSON inválido.");
  }
  if (!isRecord(raw)) throw new Error("Backup: formato inválido.");
  if (raw.version !== BACKUP_VERSION) {
    throw new Error(`Backup: versión no soportada (${String(raw.version)}).`);
  }
  if (typeof raw.exportedAt !== "string" || Number.isNaN(Date.parse(raw.exportedAt))) {
    throw new Error("Backup: exportedAt inválido.");
  }
  if (!isRecord(raw.tables)) throw new Error("Backup: falta la sección tables.");
  for (const key of Object.keys(raw.tables)) {
    if (!(BACKUP_TABLES as readonly string[]).includes(key)) {
      throw new Error(`Backup: tabla desconocida (${key}).`);
    }
  }
  const tables = {} as Record<BackupTable, BackupRow[]>;
  for (const table of BACKUP_TABLES) {
    const rows = raw.tables[table] ?? [];
    if (!Array.isArray(rows)) throw new Error(`Backup: ${table} debe ser un arreglo.`);
    tables[table] = rows.map((row, index) => parseRow(table, row, index));
  }
  return { version: BACKUP_VERSION, exportedAt: raw.exportedAt, tables };
}

export async function restoreBackup(
  client: Client,
  backup: DatabaseBackup,
  options: { confirm: boolean },
): Promise<Record<BackupTable, number>> {
  if (!options.confirm) {
    throw new Error("Backup: restore requiere confirmación explícita (--force).");
  }
  const statements: InStatement[] = [];
  for (const table of [...BACKUP_TABLES].reverse()) {
    statements.push(`DELETE FROM "${table}"`);
  }
  const counts = {} as Record<BackupTable, number>;
  for (const table of BACKUP_TABLES) {
    const rows = backup.tables[table] ?? [];
    counts[table] = rows.length;
    for (const row of rows) {
      const entries = Object.entries(row);
      for (const [column] of entries) {
        if (!IDENTIFIER.test(column)) {
          throw new Error(`Backup: columna inválida ${table}.${column}.`);
        }
      }
      statements.push({
        sql: `INSERT INTO "${table}" (${entries.map(([c]) => `"${c}"`).join(", ")}) VALUES (${entries
          .map(() => "?")
          .join(", ")})`,
        args: entries.map(([, value]) => value),
      });
    }
  }
  await client.batch(statements, "write");
  return counts;
}
