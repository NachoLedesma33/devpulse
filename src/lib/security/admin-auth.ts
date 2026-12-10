import { createHmac, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

/**
 * Autenticación del panel admin (F10-01).
 *
 * - Contraseña guardada como `scrypt:<saltHex>:<hashHex>`; nunca en claro.
 * - Cookie de sesión firmada con HMAC-SHA256 (`ADMIN_SECRET`), con expiración
 *   embebida (TTL) y comparación en tiempo constante.
 * - Rate limit en memoria por clave (IP): N fallos dentro de la ventana bloquean.
 */

const scrypt = promisify(scryptCallback);

export const ADMIN_SESSION_COOKIE = "dp_admin_session";
export const ADMIN_SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const SCRYPT_KEY_LENGTH = 32;
const TOKEN_VERSION = "v1";

/** Hash de contraseña con sal aleatoria. Formato: `scrypt:<saltHex>:<hashHex>`. */
export async function hashPassword(password: string, saltHex?: string): Promise<string> {
  const salt = saltHex ?? randomBytes(16).toString("hex");
  const derived = (await scrypt(password, salt, SCRYPT_KEY_LENGTH)) as Buffer;
  return `scrypt:${salt}:${derived.toString("hex")}`;
}

/** Verifica una contraseña contra el hash guardado en tiempo constante. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split(":");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex || !/^[0-9a-f]+$/i.test(expectedHex)) return false;
  const expected = Buffer.from(expectedHex, "hex");
  if (expected.length === 0) return false;
  const derived = (await scrypt(password, salt, expected.length)) as Buffer;
  return derived.length === expected.length && timingSafeEqual(derived, expected);
}

function hmac(secret: string, payload: string): Buffer {
  return createHmac("sha256", secret).update(payload).digest();
}

/** Firma una sesión: `v1.<expiraEnMs>.<hmacBase64Url>`. */
export function signSession(
  secret: string,
  now: number = Date.now(),
  ttlMs: number = ADMIN_SESSION_TTL_MS,
): string {
  const expiresAt = now + ttlMs;
  const payload = `${TOKEN_VERSION}.${expiresAt}`;
  const signature = hmac(secret, payload).toString("base64url");
  return `${payload}.${signature}`;
}

/** Valida firma y expiración en tiempo constante. Nunca lanza. */
export function verifySession(
  token: string | null | undefined,
  secret: string,
  now: number = Date.now(),
): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [version, expiresRaw, signature] = parts;
  if (version !== TOKEN_VERSION || !expiresRaw || !signature) return false;
  const expiresAt = Number(expiresRaw);
  if (!Number.isFinite(expiresAt) || expiresAt <= now) return false;

  const expected = hmac(secret, `${version}.${expiresRaw}`);
  let provided: Buffer;
  try {
    provided = Buffer.from(signature, "base64url");
  } catch {
    return false;
  }
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}

export interface SessionCookieOptions {
  secure?: boolean;
  ttlMs?: number;
}

/** Cabecera `Set-Cookie` de sesión con HttpOnly/SameSite=Lax. */
export function buildSessionCookie(
  secret: string,
  now: number = Date.now(),
  options: SessionCookieOptions = {},
): string {
  const ttlMs = options.ttlMs ?? ADMIN_SESSION_TTL_MS;
  const token = signSession(secret, now, ttlMs);
  const maxAge = Math.floor(ttlMs / 1000);
  const attributes = [
    `${ADMIN_SESSION_COOKIE}=${token}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAge}`,
  ];
  if (options.secure ?? process.env.NODE_ENV === "production") attributes.push("Secure");
  return attributes.join("; ");
}

/** Cabecera `Set-Cookie` que borra la sesión. */
export function clearSessionCookie(options: SessionCookieOptions = {}): string {
  const attributes = [
    `${ADMIN_SESSION_COOKIE}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0",
  ];
  if (options.secure ?? process.env.NODE_ENV === "production") attributes.push("Secure");
  return attributes.join("; ");
}

export interface RateLimiterOptions {
  maxFailures?: number;
  windowMs?: number;
}

export interface RateLimitState {
  blocked: boolean;
  retryAfterMs: number;
}

export interface RateLimiter {
  check(key: string, now?: number): RateLimitState;
  recordFailure(key: string, now?: number): void;
  reset(key: string): void;
}

/** Rate limit en memoria por clave (IP). Proceso único; suficiente para el panel. */
export function createRateLimiter(options: RateLimiterOptions = {}): RateLimiter {
  const maxFailures = options.maxFailures ?? 5;
  const windowMs = options.windowMs ?? 15 * 60 * 1000;
  const failures = new Map<string, number[]>();

  return {
    check(key, now = Date.now()) {
      const recent = (failures.get(key) ?? []).filter((at) => now - at < windowMs);
      if (recent.length === 0) failures.delete(key);
      else failures.set(key, recent);
      if (recent.length < maxFailures) return { blocked: false, retryAfterMs: 0 };
      const oldest = recent[0] ?? now;
      return { blocked: true, retryAfterMs: Math.max(0, windowMs - (now - oldest)) };
    },
    recordFailure(key, now = Date.now()) {
      const recent = (failures.get(key) ?? []).filter((at) => now - at < windowMs);
      recent.push(now);
      failures.set(key, recent);
    },
    reset(key) {
      failures.delete(key);
    },
  };
}

/** Limiter compartido por el endpoint de login. */
export const loginRateLimiter = createRateLimiter();
