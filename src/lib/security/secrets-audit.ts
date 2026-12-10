/**
 * Auditoría de secretos (F10-03).
 *
 * Escanea texto plano buscando credenciales reales: tokens de proveedor, claves
 * privadas y asignaciones de secretos con valor sospechoso. Los hallazgos se
 * reportan como `archivo:línea` con el valor REDACTADO: nunca se imprime el secreto.
 */

export interface SecretPattern {
  id: string;
  description: string;
  pattern: RegExp;
}

export interface SecretFinding {
  file: string;
  line: number;
  patternId: string;
  description: string;
}

/** Patrones de credenciales conocidas (formato del proveedor, no heurística difusa). */
export const SECRET_PATTERNS: readonly SecretPattern[] = [
  { id: "github-token", description: "GitHub token", pattern: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/ },
  {
    id: "github-pat-fine",
    description: "GitHub fine-grained PAT",
    pattern: /\bgithub_pat_[A-Za-z0-9_]{30,}\b/,
  },
  {
    id: "openai-key",
    description: "OpenAI/Anthropic style key",
    pattern: /\bsk-[A-Za-z0-9_-]{20,}\b/,
  },
  { id: "aws-key", description: "AWS access key id", pattern: /\bAKIA[0-9A-Z]{16}\b/ },
  { id: "google-key", description: "Google API key", pattern: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { id: "slack-token", description: "Slack token", pattern: /\bxox[abposr]-[0-9A-Za-z-]{10,}\b/ },
  {
    id: "stripe-key",
    description: "Stripe secret key",
    pattern: /\bsk_(live|test)_[0-9A-Za-z]{16,}\b/,
  },
  {
    id: "private-key",
    description: "Clave privada PEM",
    pattern: /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/,
  },
  {
    id: "secret-assignment",
    description: "Asignación de secreto con valor literal",
    pattern:
      /\b(?:ADMIN_SECRET|CRON_SECRET|ADMIN_PASSWORD_HASH|SMTP_APP_PASSWORD|TURSO_AUTH_TOKEN|GITHUB_TOKEN)\s*[=:]\s*["'](?![^"']*(?:\$\{|\{\{|<|your-|change-me|placeholder|example|dummy))[^"']{12,}["']/,
  },
];

/** Fragmentos que indican un valor de prueba/ejemplo, no un secreto real. */
const ALLOWLIST_MARKERS = [
  "example",
  "test-token",
  "ghp_test",
  "app-password",
  "dummy",
  "placeholder",
  "redacted",
  "change-me",
  "xxx",
  "aaaaaaaa",
  "0123456789abcdef",
  "s".repeat(32),
];

/** Archivos que no se escanean: lockfiles y snapshots generados (falsos positivos en base64). */
const EXCLUDED_PATHS = [
  /(^|[\\/])package-lock\.json$/,
  /(^|[\\/])(pnpm-lock\.yaml|yarn\.lock)$/,
  /(^|[\\/])drizzle[\\/]meta[\\/][^\\/]*_snapshot\.json$/,
  /\.min\.(?:js|css)$/,
];

/** ¿Vale la pena escanear esta ruta? */
export function isScannablePath(path: string): boolean {
  return !EXCLUDED_PATHS.some((pattern) => pattern.test(path));
}

function isAllowlisted(line: string): boolean {
  const lower = line.toLowerCase();
  return ALLOWLIST_MARKERS.some((marker) => lower.includes(marker));
}

/** Busca credenciales en un texto; devuelve hallazgos sin exponer el valor. */
export function scanText(text: string, file: string): SecretFinding[] {
  const findings: SecretFinding[] = [];
  const lines = text.split(/\r?\n/);
  lines.forEach((line, index) => {
    if (isAllowlisted(line)) return;
    for (const { id, description, pattern } of SECRET_PATTERNS) {
      if (pattern.test(line)) {
        findings.push({ file, line: index + 1, patternId: id, description });
      }
    }
  });
  return findings;
}

/**
 * `.gitignore` debe ignorar `.env*` y volver a incluir solo `.env.example`.
 * Devuelve `null` si está bien; si no, el motivo.
 */
export function checkEnvIgnored(gitignore: string): string | null {
  const lines = gitignore.split(/\r?\n/).map((line) => line.trim());
  if (!lines.includes(".env*") && !lines.includes(".env")) {
    return "`.gitignore` no ignora los archivos `.env`.";
  }
  if (!lines.includes("!.env.example")) {
    return "`.gitignore` no vuelve a incluir `.env.example`.";
  }
  return null;
}

/** Formatea un hallazgo con el valor redactado (solo ruta y línea). */
export function formatFinding(finding: SecretFinding): string {
  return `${finding.file}:${finding.line} [${finding.patternId}] ${finding.description}`;
}
