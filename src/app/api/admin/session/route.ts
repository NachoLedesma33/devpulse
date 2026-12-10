/** GET /api/admin/session (F10-02): 200 con `authenticated` si hay sesión; 401 si no. */

import { isAdminRequest } from "@/lib/security/admin-guard";

export async function GET(request: Request) {
  if (!isAdminRequest(request)) {
    return new Response(JSON.stringify({ authenticated: false }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  return new Response(JSON.stringify({ authenticated: true }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}
