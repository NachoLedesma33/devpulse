/** POST /api/admin/logout (F10-01): borra la cookie de sesión. */

import { clearSessionCookie } from "@/lib/security/admin-auth";

export async function POST() {
  return new Response(JSON.stringify({ status: "ok" }), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Set-Cookie": clearSessionCookie(),
    },
  });
}
