/**
 * POST /api/admin/login (F10-01).
 *
 * - Rate limit por IP: 5 fallos dentro de 15 min ⇒ 429 con `Retry-After`.
 * - Comparación de contraseña con scrypt + `timingSafeEqual`.
 * - Éxito ⇒ cookie de sesión firmada (HttpOnly, SameSite=Lax, TTL 8 h).
 * - Sin configuración (`ADMIN_PASSWORD_HASH`/`ADMIN_SECRET`) ⇒ 503.
 */

import { buildSessionCookie, loginRateLimiter, verifyPassword } from "@/lib/security/admin-auth";
import { requireSameOrigin } from "@/lib/security/admin-guard";

const MAX_BODY_BYTES = 1024;

function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  const first = forwarded?.split(",")[0]?.trim();
  return first && first.length > 0 ? first : "unknown";
}

function json(body: unknown, status: number, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

export async function POST(request: Request) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;

  const passwordHash = process.env.ADMIN_PASSWORD_HASH;
  const secret = process.env.ADMIN_SECRET;
  if (!passwordHash || !secret) {
    return json({ error: "Admin no configurado." }, 503);
  }

  const key = clientKey(request);
  const limit = loginRateLimiter.check(key);
  if (limit.blocked) {
    return json({ error: "Demasiados intentos. Probá más tarde." }, 429, {
      "Retry-After": String(Math.ceil(limit.retryAfterMs / 1000)),
    });
  }

  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return json({ error: "Solicitud demasiado grande." }, 413);

  let password: unknown;
  try {
    password = (JSON.parse(raw) as { password?: unknown } | null)?.password;
  } catch {
    return json({ error: "JSON inválido." }, 400);
  }
  if (typeof password !== "string" || password.length === 0) {
    return json({ error: "Falta la contraseña." }, 400);
  }

  const valid = await verifyPassword(password, passwordHash);
  if (!valid) {
    loginRateLimiter.recordFailure(key);
    return json({ error: "Credenciales inválidas." }, 401);
  }

  loginRateLimiter.reset(key);
  return json({ status: "ok" }, 200, { "Set-Cookie": buildSessionCookie(secret) });
}
