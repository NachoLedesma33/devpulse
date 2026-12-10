/**
 * Guardas de los endpoints admin (F10-02).
 *
 * - Lecturas: sin cookie de sesión válida ⇒ 401.
 * - Mutaciones (POST/PUT/PATCH/DELETE): además exigen `Origin` del mismo sitio
 *   (protección CSRF). Sin `Origin` o de otro host ⇒ 403.
 */

import { ADMIN_SESSION_COOKIE, verifySession } from "@/lib/security/admin-auth";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export interface AdminGuardOptions {
  secret?: string;
  now?: number;
  /** Orígenes extra permitidos (ej. previews). Se comparan exactos. */
  allowedOrigins?: readonly string[];
}

function adminSecret(options: AdminGuardOptions): string | null {
  const secret = options.secret ?? process.env.ADMIN_SECRET;
  return secret && secret.length > 0 ? secret : null;
}

/** Lee una cookie del header `Cookie` sin dependencias. */
export function readCookie(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const separator = part.indexOf("=");
    if (separator === -1) continue;
    if (part.slice(0, separator).trim() !== name) continue;
    const value = part.slice(separator + 1).trim();
    return value.length > 0 ? value : null;
  }
  return null;
}

/** ¿La request trae una sesión admin válida? */
export function isAdminRequest(request: Request, options: AdminGuardOptions = {}): boolean {
  const secret = adminSecret(options);
  if (!secret) return false;
  const token = readCookie(request.headers.get("cookie"), ADMIN_SESSION_COOKIE);
  return verifySession(token, secret, options.now);
}

function requestHost(request: Request): string | null {
  const forwarded = request.headers.get("x-forwarded-host");
  const host = forwarded?.split(",")[0]?.trim() || request.headers.get("host");
  if (host) return host;
  try {
    return new URL(request.url).host;
  } catch {
    return null;
  }
}

/**
 * ¿La mutación viene del mismo sitio? GET/HEAD/OPTIONS no se verifican.
 * Sin `Origin` en una mutación ⇒ false (los navegadores siempre lo envían).
 */
export function isSameOrigin(request: Request, options: AdminGuardOptions = {}): boolean {
  if (!MUTATING_METHODS.has(request.method.toUpperCase())) return true;
  const origin = request.headers.get("origin");
  if (!origin) return false;
  if (options.allowedOrigins?.includes(origin)) return true;
  const host = requestHost(request);
  if (!host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** Devuelve una respuesta 401 si no hay sesión; `null` si está autenticado. */
export function requireAdmin(request: Request, options: AdminGuardOptions = {}): Response | null {
  return isAdminRequest(request, options) ? null : json({ error: "No autorizado." }, 401);
}

/** Devuelve 403 si la mutación no es del mismo sitio; `null` si es válida. */
export function requireSameOrigin(
  request: Request,
  options: AdminGuardOptions = {},
): Response | null {
  return isSameOrigin(request, options) ? null : json({ error: "Origen no permitido." }, 403);
}

/** Guarda combinada para mutaciones admin: sesión + Origin. */
export function requireAdminMutation(
  request: Request,
  options: AdminGuardOptions = {},
): Response | null {
  return requireSameOrigin(request, options) ?? requireAdmin(request, options);
}
