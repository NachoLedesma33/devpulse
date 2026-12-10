/**
 * Lock por slot para la corrida de colección (F8-02).
 *
 * Un archivo por slot en `.tmp/locks/` creado con `wx` (falla si existe):
 * solo una invocación procesa cada slot; las demás salen sin tocar datos.
 * El nombre incluye el slot (cambia cada 30 min), así que un lock huérfano
 * de un proceso muerto solo bloquea su propio slot.
 *
 * Segunda línea de defensa: la idempotencia por `(job, slotKey)` en la
 * tabla `runs` (índice único) dentro de `runCollection`.
 */

import { closeSync, mkdirSync, openSync, unlinkSync } from "node:fs";

function lockPath(slotKey: string): string {
  const safe = slotKey.replace(/[^a-zA-Z0-9._-]/g, "-");
  return `.tmp/locks/collect:${safe}.lock`;
}

/** Intenta adquirir el lock del slot. `false` si otra corrida ya lo tiene. */
export function tryLock(slotKey: string): boolean {
  try {
    mkdirSync(".tmp/locks", { recursive: true });
    const fd = openSync(lockPath(slotKey), "wx");
    closeSync(fd);
    return true;
  } catch {
    return false;
  }
}

/** Libera el lock del slot (si existe). */
export function releaseLock(slotKey: string): void {
  try {
    unlinkSync(lockPath(slotKey));
  } catch {
    // El lock no existía o ya lo liberó otro proceso.
  }
}
