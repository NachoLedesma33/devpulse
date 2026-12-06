// @vitest-environment node
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const eslint = new ESLint({ cwd: process.cwd() });

async function lint(code: string, filePath: string) {
  const [result] = await eslint.lintText(code, { filePath });
  return result?.messages ?? [];
}

describe("fronteras de capas (ADR-001)", () => {
  const fixture = "src/lib/engines/fixture.ts";

  it("bloquea imports de app desde src/lib", async () => {
    const messages = await lint(
      'import { Home } from "@/app/page";\n\nexport const x = Home;\n',
      fixture,
    );

    expect(messages.some((message) => message.ruleId === "no-restricted-imports")).toBe(true);
  });

  it("bloquea imports de components desde src/lib", async () => {
    const messages = await lint(
      'import { Button } from "@/components/ui/button";\n\nexport const x = Button;\n',
      fixture,
    );

    expect(messages.some((message) => message.ruleId === "no-restricted-imports")).toBe(true);
  });

  it("bloquea imports de next desde src/lib", async () => {
    const messages = await lint(
      'import { headers } from "next/headers";\n\nexport const x = headers;\n',
      fixture,
    );

    expect(messages.some((message) => message.ruleId === "no-restricted-imports")).toBe(true);
  });

  it("permite imports dentro de src/lib", async () => {
    const messages = await lint(
      'import { envSchema } from "@/config/env";\n\nexport const x = envSchema;\n',
      fixture,
    );

    expect(messages.some((message) => message.ruleId === "no-restricted-imports")).toBe(false);
  });

  it("no restringe las capas superiores", async () => {
    const messages = await lint(
      'import { Button } from "@/components/ui/button";\n\nexport const x = Button;\n',
      "src/app/page.tsx",
    );

    expect(messages.some((message) => message.ruleId === "no-restricted-imports")).toBe(false);
  });
});
