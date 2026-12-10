/**
 * Contenido externo no confiable (F10-04).
 *
 * - `sanitizeExternalText`: convierte HTML de terceros en texto plano, sin
 *   `<script>`/`<style>`/`<iframe>`, comentarios ni tags (también los codificados),
 *   sin caracteres de control y con tope de longitud.
 * - `safeExternalUrl`: solo acepta `http(s)` públicos, sin credenciales embebidas
 *   ni esquemas peligrosos (`javascript:`, `data:`, `file:`).
 *
 * Nota: React ya escapa el texto al renderizar; esta capa evita que datos sucios
 * lleguen al almacenamiento y a cualquier superficie que no escape.
 */

const MAX_TEXT_LENGTH = 5_000;
const DANGEROUS_URL_SCHEMES = /^(?:javascript|data|vbscript|file|blob):/i;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/g;

function decodeEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function stripMarkup(input: string): string {
  return input
    .replace(/<(script|style|iframe|object|embed)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]*>/g, " ");
}

/** Texto plano seguro a partir de HTML externo. */
export function sanitizeExternalText(input: string, maxLength = MAX_TEXT_LENGTH): string {
  const firstPass = stripMarkup(input);
  const decoded = decodeEntities(firstPass);
  // Una segunda pasada elimina tags que venían codificados (`&lt;script&gt;`).
  const secondPass = stripMarkup(decoded);
  const cleaned = secondPass.replace(CONTROL_CHARS, " ").replace(/\s+/g, " ").trim();
  return cleaned.length > maxLength ? cleaned.slice(0, maxLength).trimEnd() : cleaned;
}

/** URL externa segura o `null` si el esquema/forma no es aceptable. */
export function safeExternalUrl(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > 2_048) return null;
  if (CONTROL_CHARS.test(trimmed)) return null;
  if (DANGEROUS_URL_SCHEMES.test(trimmed.replace(/[\s]/g, ""))) return null;

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  if (!url.hostname) return null;
  return url.toString();
}
