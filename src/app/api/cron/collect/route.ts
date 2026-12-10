/**
 * POST /api/cron/collect.
 *
 * - Sin header `Authorization` ⇒ 401.
 * - Secreto inválido ⇒ 401 (comparación en tiempo constante).
 * - Sin `CRON_SECRET` configurado ⇒ 503.
 * - Secreto válido ⇒ 200.
 *
 * Ojo: este endpoint NO recolecta; solo valida el secreto.
 * La colección programada corre con `npm run collect`
 * (.github/workflows/collect.yml, cada 30 min contra Turso).
 */

import { timingSafeEqual } from "node:crypto";

function tokenMatches(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return json({ error: "Cron no configurado." }, 503);
  }

  const auth = request.headers.get("authorization");
  if (!auth) {
    return json({ error: "Falta el header Authorization." }, 401);
  }

  const token = auth.startsWith("Bearer ") ? auth.slice("Bearer ".length) : "";
  if (!tokenMatches(token, secret)) {
    return json({ error: "Secreto inválido." }, 401);
  }

  return json(
    {
      status: "ok",
      message: "Secret validated. Collection scheduled via GitHub Actions.",
      triggeredAt: new Date().toISOString(),
    },
    200,
  );
}
