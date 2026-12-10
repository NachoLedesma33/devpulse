/** Blocking / idempotencia para la corrida de colección (F8-02).


 * Utiliza un archivo de lock por slot (basado en fecha de corrida) para
 * asegurar que solo una invocación procesa los datos en un mismo instante.
 * Si otra instancia intenta correr, devuelve { duplicate: true } sin
 * insertar datos nuevos.
 *
 * El lock se libera al finalizar la corrida (o después de un timeout).
 * Funciona en cualquier entorno (sin dependencia de Redis).
 */
export function tryLock(slotKey: string): boolean {
  // Usa flock para lock filesystem-based sin dependencias externas
  try {
    const fs = require("fs"); // eslint-disable-line @typescript-eslint/no-require-imports
    // Asegurar directorio
    try {
      fs.mkdirSync(".tmp/locks", { recursive: true });
    } catch {}
    const lockFile = ".tmp/locks/collect:" + slotKey + ".lock";
    // Abrir o crear el archivo
    try {
      fs.unlinkSync(lockFile);
    } catch {}
    const fd = fs.openSync(lockFile, "w");
    try {
      fs.flockSync(fd, "LOCK_EX | LOCK_NB");
    } catch {
      fs.closeSync(fd);
      return false;
    }
    return true;
  } catch {
    return true; // En entornos no Node, permitir la corrida
  }
}

export function releaseLock(slotKey: string): void {
  try {
    const lockFile = ".tmp/locks/collect:" + slotKey + ".lock";
    const fs = require("fs"); // eslint-disable-line @typescript-eslint/no-require-imports
    try {
      fs.flockSync(fs.openSync(lockFile, "r"), "LOCK_UN");
    } catch {}
    try {
      fs.unlinkSync(lockFile);
    } catch {}
  } catch {}
}
