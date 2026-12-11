/**
 * /api/admin/settings (F11-09).
 *
 * - GET: exige sesión admin; devuelve los ajustes de la allowlist.
 * - PUT: exige sesión + mismo Origin (`requireAdminMutation`); valida la
 *   clave contra la allowlist y el valor contra su schema (F11-08).
 */

import { z } from "zod";

import { getDb } from "@/lib/db/client";
import {
  getNotificationSettings,
  getRetentionDays,
  isSettingKey,
  setSetting,
} from "@/lib/db/settings";
import { requireAdmin, requireAdminMutation } from "@/lib/security/admin-guard";

const MAX_BODY_BYTES = 1024;

const updateSchema = z.object({
  key: z.string(),
  value: z.unknown(),
});

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function GET(request: Request) {
  const authError = requireAdmin(request);
  if (authError) return authError;

  try {
    const db = getDb();
    const retentionDays = await getRetentionDays(db);
    const notificationSettings = await getNotificationSettings(db);
    return json({ retentionDays, notificationSettings }, 200);
  } catch {
    return json({ error: "No se pudieron leer los ajustes." }, 500);
  }
}

export async function PUT(request: Request) {
  const guardError = requireAdminMutation(request);
  if (guardError) return guardError;

  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return json({ error: "Solicitud demasiado grande." }, 413);

  let body: z.infer<typeof updateSchema>;
  try {
    body = updateSchema.parse(JSON.parse(raw));
  } catch {
    return json({ error: "JSON inválido: se espera { key, value }." }, 400);
  }

  if (!isSettingKey(body.key)) {
    return json({ error: `Clave no permitida: ${body.key}` }, 400);
  }

  try {
    const row = await setSetting(getDb(), body.key, body.value);
    return json({ key: row.key, value: row.value, updatedAt: row.updatedAt }, 200);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return json({ error: "Valor inválido para la clave indicada." }, 400);
    }
    return json({ error: "No se pudo guardar el ajuste." }, 500);
  }
}
