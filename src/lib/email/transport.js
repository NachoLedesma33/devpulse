 /** Módulo de email (F7).
  * Envío de email y reportes de resumen.
  *
  * Cero costo obligatorio: modo simulado si faltan credenciales GMAIL_*.
  */

 // Parámetros de email.
 export type SendEmailParams = {
   to: string;
   subject: string;
   html: string;
   text?: string;
 };

 // Interfaz de transporte.
 export type EmailTransport = {
   send(params: SendEmailParams): Promise<{ messageId: string; accepted: string[] }>;
   test(): Promise<boolean>;
 };

 // Transportes (implementados en smtp.ts).
 export const getTransport = (): EmailTransport => { throw "use ./smtp"; };
 export const smtpConfigured = (): boolean => { throw "use ./smtp"; };
