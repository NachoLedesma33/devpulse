/**
 * `npm run audit:secrets` (F10-03).
 *
 * Escanea los archivos versionados y, si existe, el bundle cliente de `.next/static`.
 * Sale con código 1 si encuentra credenciales o si `.next` filtró variables de servidor.
 * Nunca imprime el valor del secreto: solo patrón, archivo y línea.
 */

import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join } from "node:path";

import {
  formatFinding,
  isScannablePath,
  scanText,
  type SecretFinding,
} from "../src/lib/security/secrets-audit";

const TEXT_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".mts",
  ".cts",
  ".json",
  ".jsonc",
  ".md",
  ".mdx",
  ".txt",
  ".yml",
  ".yaml",
  ".sql",
  ".css",
  ".html",
  ".env",
  ".example",
  ".ps1",
  ".sh",
]);

const SERVER_ONLY_ENV = ["ADMIN_SECRET", "CRON_SECRET", "SMTP_APP_PASSWORD", "TURSO_AUTH_TOKEN"];

function isTextFile(path: string): boolean {
  const ext = extname(path);
  if (TEXT_EXTENSIONS.has(ext)) return true;
  const base = path.split(/[\\/]/).pop() ?? "";
  return base.startsWith(".env") || base.endsWith(".example");
}

function trackedFiles(): string[] {
  const output = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" });
  return output
    .split("\0")
    .filter((file) => file.length > 0 && isTextFile(file) && isScannablePath(file));
}

function walk(path: string): string[] {
  if (!existsSync(path)) return [];
  const files: string[] = [];
  for (const entry of readdirSync(path)) {
    const full = join(path, entry);
    const stats = statSync(full);
    if (stats.isDirectory()) files.push(...walk(full));
    else if (full.endsWith(".js")) files.push(full);
  }
  return files;
}

function scanFiles(files: readonly string[]): SecretFinding[] {
  const findings: SecretFinding[] = [];
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    findings.push(...scanText(text, file));
  }
  return findings;
}

function leakedServerEnv(files: readonly string[]): string[] {
  const leaks: string[] = [];
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    for (const name of SERVER_ONLY_ENV) {
      if (text.includes(`process.env.${name}`)) leaks.push(`${file}: ${name}`);
    }
  }
  return leaks;
}

const repoFindings = scanFiles(trackedFiles());
const bundleFiles = walk(join(".next", "static"));
const bundleFindings = scanFiles(bundleFiles);
const bundleLeaks = leakedServerEnv(bundleFiles);

const findings = [...repoFindings, ...bundleFindings];

if (findings.length > 0) {
  console.error(`Auditoría de secretos: ${findings.length} hallazgo(s).`);
  for (const finding of findings) console.error(`  - ${formatFinding(finding)}`);
  process.exitCode = 1;
}

if (bundleLeaks.length > 0) {
  console.error("El bundle cliente referencia variables de servidor:");
  for (const leak of bundleLeaks) console.error(`  - ${leak}`);
  process.exitCode = 1;
}

if (findings.length === 0 && bundleLeaks.length === 0) {
  console.log(
    `Auditoría de secretos OK: 0 hallazgos en ${trackedFiles().length} archivos versionados` +
      (bundleFiles.length > 0 ? ` y ${bundleFiles.length} archivos de bundle.` : "."),
  );
}
