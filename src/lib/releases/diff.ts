/**
 * Diff entre release y su versión anterior (F6-03).
 *
 * Compara las notas publicadas por la fuente línea a línea (sin distinguir
 * mayúsculas ni espacios extra). Nunca inventa cambios: si falta una de las
 * dos notas, devuelve un aviso explícito en vez de una lista vacía.
 */

export interface ReleaseDiff {
  previousVersion: string | null;
  added: string[];
  removed: string[];
  /** Aviso cuando no se puede comparar; `null` si hay diff calculado. */
  note: string | null;
}

function normalizeLine(line: string): string {
  return line.trim().replace(/\s+/g, " ").toLocaleLowerCase("es");
}

/** Líneas no vacías de un texto de notas. */
export function splitNotes(notes: string | null | undefined): string[] {
  if (!notes) return [];
  return notes
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

/** Líneas agregadas y quitadas, comparando texto normalizado. */
export function diffNotes(
  previous: readonly string[],
  next: readonly string[],
): { added: string[]; removed: string[] } {
  const previousKeys = new Set(previous.map(normalizeLine));
  const nextKeys = new Set(next.map(normalizeLine));
  return {
    added: next.filter((line) => !previousKeys.has(normalizeLine(line))),
    removed: previous.filter((line) => !nextKeys.has(normalizeLine(line))),
  };
}

/** Texto de notas guardado en `releases.highlights.summary`, si existe. */
export function summaryFromHighlights(highlights: unknown): string | null {
  if (!highlights || typeof highlights !== "object") return null;
  const summary = (highlights as Record<string, unknown>).summary;
  return typeof summary === "string" && summary.trim() !== "" ? summary.trim() : null;
}

export interface ReleaseNotes {
  version: string;
  notes: string | null;
}

/** Diff de notas con fallback explícito cuando falta información. */
export function buildReleaseDiff(
  current: ReleaseNotes,
  previous: ReleaseNotes | null | undefined,
): ReleaseDiff {
  if (!previous) {
    return {
      previousVersion: null,
      added: [],
      removed: [],
      note: "No hay una versión anterior registrada para comparar.",
    };
  }

  const previousLines = splitNotes(previous.notes);
  const currentLines = splitNotes(current.notes);

  if (currentLines.length === 0) {
    return {
      previousVersion: previous.version,
      added: [],
      removed: [],
      note: "Esta versión no publicó notas; no se puede mostrar qué cambió.",
    };
  }
  if (previousLines.length === 0) {
    return {
      previousVersion: previous.version,
      added: [],
      removed: [],
      note: "La versión anterior no publicó notas; no hay base para comparar.",
    };
  }

  const { added, removed } = diffNotes(previousLines, currentLines);
  if (added.length === 0 && removed.length === 0) {
    return {
      previousVersion: previous.version,
      added,
      removed,
      note: "Las notas son equivalentes a la versión anterior: sin cambios detectados.",
    };
  }

  return { previousVersion: previous.version, added, removed, note: null };
}
