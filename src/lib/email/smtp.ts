import nodemailer from "nodemailer";

/** Credenciales SMTP (Gmail App Password); SMTP_* canónico, GMAIL_* legacy. */
function smtpAuth(): { user: string; pass: string } {
  return {
    user: process.env.SMTP_USER ?? process.env.GMAIL_USER ?? "",
    pass: process.env.SMTP_APP_PASSWORD ?? process.env.GMAIL_APP_PASSWORD ?? "",
  };
}

/** Indica si el transporte está configurado. */
export function smtpConfigured(): boolean {
  const auth = smtpAuth();
  return !!(auth.user && auth.pass);
}

/** Modo simulado. */
const simulatedQueue: unknown[] = [];

export function isSimulated(): boolean {
  return process.env.LOCAL_EMAIL === "1" || !smtpConfigured();
}

/** Transporte simulado. */
export function createSimulatedTransport(): {
  send: (p: {
    to: string;
    subject: string;
    html: string;
    text?: string;
  }) => Promise<{ messageId: string; accepted: string[] }>;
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

/** Transporte SMTP real vía nodemailer; sin credenciales o con LOCAL_EMAIL=1 cae al simulado. */
export function createSmtpTransport(): ReturnType<typeof createSimulatedTransport> {
  if (!smtpConfigured() || process.env.LOCAL_EMAIL === "1") {
    return createSimulatedTransport();
  }
  const auth = smtpAuth();
  const transporter = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth,
  });
  return {
    send: async (params) => {
      const info = await transporter.sendMail({
        from: auth.user,
        to: params.to,
        subject: params.subject,
        html: params.html,
        text: params.text,
      });
      return {
        messageId: info.messageId,
        accepted: Array.isArray(info.accepted) ? info.accepted.map(String) : [params.to],
      };
    },
    test: async () => {
      try {
        await transporter.verify();
        return true;
      } catch {
        return false;
      }
    },
  };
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
