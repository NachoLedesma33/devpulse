import "server-only";

import { z } from "zod";

/**
 * Única puerta de entrada a `process.env`. Si un valor falta o es inválido,
 * el error dice qué variable y por qué. Nunca se importa desde un Client
 * Component: `server-only` lo rompe en build.
 *
 * La validación es perezosa a propósito: `next build` no necesita secretos,
 * la primera request que toque `getEnv()` sí.
 */
export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),

  // Base de datos (Turso en prod, archivo libSQL local en dev).
  TURSO_DATABASE_URL: z
    .string()
    .trim()
    .min(1, "TURSO_DATABASE_URL es obligatoria (libsql://… en prod, file:./.tmp/dev.db en local)."),
  TURSO_AUTH_TOKEN: z.string().trim().min(1, "TURSO_AUTH_TOKEN es obligatorio."),

  // Recolección (GitHub API).
  GITHUB_TOKEN: z.string().trim().min(1, "GITHUB_TOKEN es obligatorio."),

  // Seguridad (ADR-006). Longitudes mínimas para que no se use algo trivial.
  CRON_SECRET: z.string().trim().min(16, "CRON_SECRET debe tener al menos 16 caracteres."),
  ADMIN_SECRET: z.string().trim().min(32, "ADMIN_SECRET debe tener al menos 32 caracteres."),
  ADMIN_PASSWORD_HASH: z.string().trim().min(1, "ADMIN_PASSWORD_HASH es obligatorio."),

  // Email (ADR-004).
  SMTP_USER: z.email("SMTP_USER debe ser un email válido."),
  SMTP_APP_PASSWORD: z.string().trim().min(1, "SMTP_APP_PASSWORD es obligatorio."),
  MAIL_FROM: z.string().trim().min(3, "MAIL_FROM es obligatorio (ej: DevPulse <tu@gmail.com>)."),
  MAIL_TO: z.email("MAIL_TO debe ser un email válido."),

  // Opcional: Ollama local (ADR-005). Vacío o ausente = el motor no intenta LLM.
  LOCAL_LLM_URL: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z
      .url({ error: "LOCAL_LLM_URL debe ser una URL válida (ej: http://localhost:11434)." })
      .optional(),
  ),
});

export type Env = z.infer<typeof envSchema>;

export function parseEnv(source: Record<string, string | undefined> = process.env): Env {
  const result = envSchema.safeParse(source);

  if (!result.success) {
    throw new Error(`Configuración de entorno inválida:\n${z.prettifyError(result.error)}`);
  }

  return result.data;
}

let cachedEnv: Env | undefined;

export function getEnv(): Env {
  cachedEnv ??= parseEnv();
  return cachedEnv;
}
