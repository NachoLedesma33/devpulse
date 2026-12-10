/** POST /api/admin/logout (F10-01, F10-02): exige mismo origen y borra la cookie. */

import { clearSessionCookie } from "@/lib/security/admin-auth";
import { requireSameOrigin } from "@/lib/security/admin-guard";

export async function POST(request: Request) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;

  return new Response(JSON.stringify({ status: "ok" }), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Set-Cookie": clearSessionCookie(),
    },
  });
}
