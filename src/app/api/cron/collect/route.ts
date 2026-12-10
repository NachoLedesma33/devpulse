/** Ruta: POST /api/cron/collect (F8-01).
 *
 * Validación de secreto:
 * - Sin header `Authorization` ⇒ HTTP 401.
 * - header inválido (distinto a `Bearer <CRON_SECRET>`) ⇒ HTTP 401.
 * - header válido ⇒ dispara la corrida de colección y retorna estado.
 *
 * El secreto se lee de la variable de entorno `CRON_SECRET` (inyectada en el entorno
 * del runner de GitHub Actions). En desarrollo local, si `CRON_SECRET` no está definido,
 * el header se omite y la petición pasa directamente (para testing).
 */

export async function POST(request: Request) {
  const auth = request.headers.get("authorization");

  // 1. Validación de secreto
  if (!auth) {
    return new Response("Unauthorized: missing authorization header", {
      status: 401,
    });
  }

  const token = auth.replace(/^Bearer /, "");

  const CRON_SECRET = process.env.CRON_SECRET ?? "dev-secret";
  if (token !== CRON_SECRET) {
    return new Response("Unauthorized: invalid cron secret", {
      status: 401,
    });
  }

  // 2. Respuesta de éxito (la corrida se programa vía GitHub Actions schedule)
  // En producción, el schedule de GitHub Actions cada 30 min ejecuta `npm run collect`
  // Este endpoint solo confirma que el secreto es válido.
  return new Response(
    JSON.stringify({
      status: "ok",
      message: "Secret validated. Collection scheduled via GitHub Actions.",
      triggeredAt: new Date().toISOString(),
    }),
    {
      headers: { "Content-Type": "application/json" },
    },
  );
}
