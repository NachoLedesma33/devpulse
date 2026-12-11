/** Módulo de email (F7).
 *
 * Provee:
 * - `sendEmail(params)`: envía un email único.
 * - `buildSummaryReport(items, options)`: construye un reporte agrupado por plataforma
 *   con selección de ítems, filtros de severity y deduplicación.
 * - `getTransport()`: retorna el transporte SMTP simulado o real según configuración.
 * - `smtpConfigured()`: chequea si las credenciales de Gmail están presentes.
 *
 * Cero costo obligatorio: si faltan `GMAIL_USER` + `GMAIL_APP_PASSWORD`, las operaciones
 * de email son *no-ops* silenciosas (modo simulado). Esto permite correr el proyecto
 * en Vercel Hobby sin pagar servicio de email transaccional.
 *
 * Variables de entorno (en `.env.local`, nunca en repo):
 * - `GMAIL_USER`: dirección de Gmail (ej. nombre@gmail.com)
 * - `GMAIL_APP_PASSWORD`: contraseña de aplicación de Gmail (https://myaccount.google.com/apppasswords)
 * - `LOCAL_EMAIL=1`: fuerza modo simulado aun cuando haya credenciales.
 */

// Re-exporta desde los sub-módulos.
export { getTransport, smtpConfigured } from "./smtp";
export type { SendEmailParams, EmailTransport } from "./transport";
export {
  filterItemsBySeverity,
  deduplicateItems,
  buildSummaryReport,
  type Severity,
  type SummaryReport,
  type SummaryItem,
} from "./summary";
export { subjectFromReport, htmlFromReport, textFromReport, renderEmail } from "./templates";
export {
  deliverSummary,
  getNotificationByChannelPeriod,
  MAX_DELIVERY_ATTEMPTS,
  NOTIFICATION_STATUSES,
  type DeliverSummaryParams,
  type DeliverSummaryResult,
  type NotificationStatus,
} from "./delivery";
export {
  buildReportsForPeriod,
  currentPeriodWindow,
  loadSummaryItems,
  type LoadSummaryItemsParams,
  type PeriodReports,
} from "./report";
