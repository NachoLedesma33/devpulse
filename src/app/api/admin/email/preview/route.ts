/**
 * POST /api/admin/email/preview (F7-07).
 *
 * «Enviarme una prueba»: arma el resumen del período actual con datos reales
 * y lo envía al destinatario configurado (`notificationRecipient`), con
 * registro en `notifications` (canal `email-preview:<plataforma>`).
 * Exige sesión admin + mismo Origin (`requireAdminMutation`).
 */

import { getDb } from "@/lib/db/client";
import { getNotificationSettings } from "@/lib/db/settings";
import { deliverSummary } from "@/lib/email/delivery";
import { buildReportsForPeriod } from "@/lib/email/report";
import { createSmtpTransport, isSimulated } from "@/lib/email/smtp";
import { renderEmail } from "@/lib/email/templates";
import { requireAdminMutation } from "@/lib/security/admin-guard";

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function POST(request: Request) {
  const guardError = requireAdminMutation(request);
  if (guardError) return guardError;

  try {
    const db = getDb();
    const settings = await getNotificationSettings(db);
    if (!settings.recipient) {
      return json(
        { error: "Falta destinatario: configurá notificationRecipient en los ajustes." },
        400,
      );
    }

    const now = Date.now();
    const { periodStart, periodEnd, reports } = await buildReportsForPeriod(db, settings, now);
    const itemCount = reports.reduce((acc, report) => acc + report.items.length, 0);
    if (itemCount === 0) {
      return json(
        {
          status: "empty",
          simulated: isSimulated(),
          periodStart,
          periodEnd,
          reports: [],
        },
        200,
      );
    }

    const transport = createSmtpTransport();
    const results = [];
    for (const report of reports) {
      const rendered = renderEmail(report);
      const result = await deliverSummary({
        db,
        transport,
        channel: `email-preview:${report.platform}`,
        periodStart,
        periodEnd,
        itemCount: report.items.length,
        email: { to: settings.recipient, ...rendered },
        now,
      });
      results.push({ platform: report.platform, ...result });
    }

    return json(
      {
        status: results.every((r) => r.status === "sent" || r.skippedDuplicate) ? "sent" : "failed",
        simulated: isSimulated(),
        periodStart,
        periodEnd,
        reports: results,
      },
      200,
    );
  } catch {
    return json({ error: "No se pudo enviar la prueba." }, 500);
  }
}
