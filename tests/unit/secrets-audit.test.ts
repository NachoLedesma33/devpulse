// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  checkEnvIgnored,
  formatFinding,
  isScannablePath,
  scanText,
} from "@/lib/security/secrets-audit";

/** Construye cadenas en runtime para no dejar patrones literales en el repo. */
const token = (...parts: string[]) => parts.join("");

const fakeGithub = token("ghp", "_", "Ab3".repeat(12));
const fakeOpenai = token("sk", "-", "Q7x".repeat(8));
const fakeAws = token("AK", "IA", "Z9Y8X7W6V5U4T3S2");
const fakePem = token("-----BEGIN ", "RSA ", "PRIVATE KEY-----");
const fakeAssignment = token("ADMIN", "_SECRET=", '"', "Zq9".repeat(8), '"');

function walk(path: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(path)) {
    const full = join(path, entry);
    if (statSync(full).isDirectory()) files.push(...walk(full));
    else files.push(full);
  }
  return files;
}

describe("scanText (F10-03)", () => {
  it("detecta un token de GitHub", () => {
    const findings = scanText(`const x = "${fakeGithub}";`, "src/a.ts");
    expect(findings).toHaveLength(1);
    expect(findings[0]?.patternId).toBe("github-token");
    expect(findings[0]?.line).toBe(1);
  });

  it("detecta claves de OpenAI, AWS y PEM", () => {
    expect(scanText(fakeOpenai, "a").some((f) => f.patternId === "openai-key")).toBe(true);
    expect(scanText(fakeAws, "a").some((f) => f.patternId === "aws-key")).toBe(true);
    expect(scanText(fakePem, "a").some((f) => f.patternId === "private-key")).toBe(true);
  });

  it("detecta una asignación de secreto con valor real", () => {
    const findings = scanText(fakeAssignment, ".env");
    expect(findings.some((f) => f.patternId === "secret-assignment")).toBe(true);
  });

  it("no marca placeholders ni valores de test", () => {
    const safe = [
      'ADMIN_SECRET="change-me"',
      'CRON_SECRET="your-secret-here"',
      "const key = process.env.ADMIN_SECRET;",
      "GITHUB_TOKEN=placeholder-value",
    ].join("\n");
    expect(scanText(safe, "a.ts")).toEqual([]);
  });

  it("reporta la línea correcta y no expone el valor", () => {
    const text = ["primera", `x = "${fakeGithub}"`, "tercera"].join("\n");
    const [finding] = scanText(text, "src/x.ts");
    const rendered = formatFinding(finding!);
    expect(rendered).toContain("src/x.ts:2");
    expect(rendered).not.toContain(fakeGithub);
  });

  it("ignora lockfiles y snapshots generados", () => {
    expect(isScannablePath("package-lock.json")).toBe(false);
    expect(isScannablePath("drizzle/meta/0004_snapshot.json")).toBe(false);
    expect(isScannablePath("src/lib/x.ts")).toBe(true);
  });
});

describe("checkEnvIgnored (F10-03)", () => {
  it("acepta .env* con .env.example incluido", () => {
    expect(checkEnvIgnored(".env*\n!.env.example\n")).toBeNull();
  });

  it("rechaza cuando .env no está ignorado", () => {
    expect(checkEnvIgnored("node_modules/\n")).toMatch(/no ignora/);
  });

  it("rechaza cuando no se re-incluye .env.example", () => {
    expect(checkEnvIgnored(".env*\n")).toMatch(/env\.example/);
  });
});

describe("el repo versionado no contiene secretos", () => {
  const roots = ["src", "scripts", "tests", "docs"].map((dir) => join(process.cwd(), dir));
  const files = roots.flatMap((root) => walk(root)).filter((file) => isScannablePath(file));

  it("escanea src, scripts, tests y docs sin hallazgos", () => {
    const findings = files.flatMap((file) => scanText(readFileSync(file, "utf8"), file));
    expect(findings.map((finding) => formatFinding(finding))).toEqual([]);
  });

  it(".gitignore ignora los .env", () => {
    const gitignore = readFileSync(join(process.cwd(), ".gitignore"), "utf8");
    expect(checkEnvIgnored(gitignore)).toBeNull();
  });
});
