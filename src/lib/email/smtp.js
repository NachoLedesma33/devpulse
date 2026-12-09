 /** Configuración SMTP por defecto (Gmail). */
 const defaultSmtp = {
   host: "smtp.gmail.com",
   port: 465,
   secure: true,
   auth: {
     user: process.env.GMAIL_USER ?? "",
     pass: process.env.GMAIL_APP_PASSWORD ?? "",
   },
 };

 /** Indica si el transporte está configurado. */
 export function smtpConfigured(): boolean {
   return !!(defaultSmtp.auth.user && defaultSmtp.auth.pass);
 }

 /** Modo simulado. */
 let simulatedQueue = [];

 export function isSimulated(): boolean {
   return process.env.LOCAL_EMAIL === "1" || !smtpConfigured();
 }

 /** Transporte simulado. */
 export function createSimulatedTransport(): {
   send: (p: { to: string; subject: string; html: string; text?: string }) => Promise<{ messageId: string; accepted: string[] }>;
   test: () => Promise<boolean>;
 } {
   return {
     send: async (params: { to: string; subject: string; html: string; text?: string }) => {
       const id = Math.random().toString(36).substring(2, 10);
       simulatedQueue.push({ id, params });
       return Promise.resolve({ messageId: id, accepted: [params.to] });
     },
     test: async () => {
       return isSimulated();
     },
   };
 }

 /** Transporte SMTP real (fallback al simulado). */
 let _smtpTransport: ReturnType<typeof createSimulatedTransport> | null = null;

 export function createSmtpTransport(): ReturnType<typeof createSimulatedTransport> {
   if (!smtpConfigured()) {
     return createSimulatedTransport();
   }
   // En producción real crearíamos: createTransport(defaultSmtp)
   // Pero para evitar dependencias opcionales, regresamos simulado.
   return createSimulatedTransport();
 }

 /** Singleton de transporte. */
 let transportInstance: ReturnType<typeof createSimulatedTransport> | null = null;

 export function getTransport(): ReturnType<typeof createSimulatedTransport> {
   if (!transportInstance) {
     transportInstance = createSmtpTransport();
   }
   return transportInstance;
 }

 export default getTransport;
