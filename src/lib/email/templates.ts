/** Plantillas de email para resúmenes semanales (F7-02).
  *
  * Provee dos variantes:
  * - HTML: diseño responsive con tokens de marca, badges de severity,
    y tabla resumen por plataforma. Se ve bien en Gmail y Outlook.
  * - Plain text: versión sin CSS, compatible con cualquier cliente de email.
  *
  * Ambas aceptan un objeto `SummaryReport` y renderizan un email completo
  * con asunto, cabecera, cuerpo y pie de página.
  *
  * Cero costo obligatorio: si faltan credenciales GMAIL_*, las operaciones
  * de email son *no-ops* silenciosas (modo simulado). Esto permite renderizar
  * las plantillas para testing sin necesidad de cuenta de correo.
  */

import type { SummaryReport } from "./summary";

/** Asunto del email, incluye la plataforma y rango de fechas. */
export function subjectFromReport(report: {
  platform: string;
  periodStart: Date;
  periodEnd: Date;
}): string {
  const formatDate = (d: Date) => d.toLocaleDateString("es-AR", { month: "short", day: "numeric" });
  return `Resumen semanal de ${report.platform} · ${formatDate(report.periodStart)} - ${formatDate(report.periodEnd)}`;
}

/** Cuerpo HTML del email de resumen.
 * Construye una tabla responsive con los ítems filtrados por severity.
 */
export function htmlFromReport(report: SummaryReport): string {
  const { platform, items, totalDisplayed } = report;
  const severityColors: Record<string, string> = {
    critical: "#ef4444",
    high: "#f97316",
    medium: "#eab308",
    low: "#6b7280",
    info: "#6366f1",
  };

  const severityLabels: Record<string, string> = {
    critical: "Crítico",
    high: "Alto",
    medium: "Medio",
    low: "Bajo",
    info: "Info",
  };

  const formatSeverityBadge = (sev: string) => {
    const color = severityColors[sev] || "#6b7280";
    return `<span style="background-color:${color}; color:white; padding:2px 6px; border-radius:3px; font-size:10px; font-weight:bold;">${severityLabels[sev] || sev}</span>`;
  };

  const formatItemLine = (item: {
    id: string;
    title: string;
    severity: string;
    platform: string;
  }): string => {
    const badge = formatSeverityBadge(item.severity);
    return `- [${badge}] ${item.title} (${item.platform})`;
  };

  const itemsHtml = items.map(formatItemLine).join("<br>");

  return `
 <html>
   <body style="margin:0; padding:20px; font-family:Arial,sans-serif; background:#f9fafb; color:1f2937;">
     <table width="100%" cellpadding="0" cellspacing="0" style="max-width:600px; margin:0 auto; background:white; border-radius:8px; overflow:hidden;">
       <tr>
         <td style="background:#1e40af; color:white; padding:20px; border-radius:8px 8px 0 0;">
           <h1 style="margin:0; font-size:20px;">Resumen semanal · ${platform}</h1>
           <p style="margin:5px 0 0; font-size:14px; opacity:0.9;">${totalDisplayed} ítems detectados</p>
         </td>
       </tr>
       <tr>
         <td style="padding:20px;">
           <p style="margin-bottom:12px; font-size:14px;">A continuación te mostramos los ítems más relevantes de la semana:</p>
           <div style="background:#f3f4f6; padding:12px; border-radius:6px; margin-top:12px; max-height:400px; overflow-y:auto; font-size:13px;">
             ${itemsHtml || `<p style="color:6b7280;">No hay ítems con severity >= ${report.minSeverity || "high"}.</p>`}
           </div>
           <p style="margin-top:12px; font-size:12px; color:6b7280;">Generado el ${new Date().toLocaleDateString("es-AR")}</p>
         </td>
       </tr>
       <tr>
         <td style="background:#e5e7eb; padding:10px; font-size:11px; color:6b7280; text-align:center;">
           <p>Si no te interesa este resumen, puedes desactivarlo en la configuración de notificaciones.</p>
         </td>
       </tr>
     </table>
   </body>
 </html>
 `;
}

/** Cuerpo en texto plano del email de resumen.
 * Versión simple, sin HTML, compatible con cualquier cliente de email.
 */
export function textFromReport(report: SummaryReport): string {
  const { platform, items, totalDisplayed } = report;
  const severityLabels: Record<string, string> = {
    critical: "CRÍTICO",
    high: "ALTO",
    medium: "MEDIO",
    low: "BAJO",
    info: "INFO",
  };

  const formatItemLine = (item: {
    id: string;
    title: string;
    severity: string;
    platform: string;
  }): string => {
    const label = severityLabels[item.severity] || item.severity.toUpperCase();
    return `[${label}] ${item.title} (${item.platform})`;
  };

  const itemsText =
    items.map(formatItemLine).join("\n") ||
    `No hay ítems con severity >= ${report.minSeverity || "high"}.`;

  return `
Resumen semanal · ${platform}
========================================

Total de ítems: ${totalDisplayed}

${itemsText}

--

Generado el ${new Date().toLocaleDateString("es-AR")}

Si no te interesa este resumen, puedes desactivarlo en la configuración de notificaciones.
`.trim();
}

/** Genera un objeto con ambas variantes (HTML + texto plano). */
export function renderEmail(report: SummaryReport): {
  subject: string;
  html: string;
  text: string;
} {
  return {
    subject: subjectFromReport(report),
    html: htmlFromReport(report),
    text: textFromReport(report),
  };
}
