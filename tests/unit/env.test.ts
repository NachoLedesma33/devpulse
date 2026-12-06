import { describe, expect, it } from "vitest";

import { parseEnv } from "@/config/env";

const validEnv = {
  NODE_ENV: "test",
  TURSO_DATABASE_URL: "file:./.tmp/test.db",
  TURSO_AUTH_TOKEN: "test-token",
  GITHUB_TOKEN: "ghp_test",
  CRON_SECRET: "0123456789abcdef",
  ADMIN_SECRET: "a".repeat(32),
  ADMIN_PASSWORD_HASH: "scrypt:test",
  SMTP_USER: "dev@example.com",
  SMTP_APP_PASSWORD: "app-password",
  MAIL_FROM: "DevPulse <dev@example.com>",
  MAIL_TO: "dev@example.com",
} satisfies Record<string, string>;

describe("parseEnv", () => {
  it("accepts a complete environment", () => {
    const env = parseEnv(validEnv);

    expect(env.NODE_ENV).toBe("test");
    expect(env.MAIL_TO).toBe("dev@example.com");
    expect(env.LOCAL_LLM_URL).toBeUndefined();
  });

  it("names every missing required variable", () => {
    const { CRON_SECRET: _cron, SMTP_USER: _smtp, ...incomplete } = validEnv;

    expect(() => parseEnv(incomplete)).toThrow(/CRON_SECRET/);
    expect(() => parseEnv(incomplete)).toThrow(/SMTP_USER/);
  });

  it("rejects secrets that are too short", () => {
    expect(() => parseEnv({ ...validEnv, ADMIN_SECRET: "short" })).toThrow(
      /ADMIN_SECRET.*al menos 32/,
    );
  });

  it("treats an empty LOCAL_LLM_URL as absent", () => {
    expect(parseEnv({ ...validEnv, LOCAL_LLM_URL: "" }).LOCAL_LLM_URL).toBeUndefined();
  });

  it("validates the optional LLM url when present", () => {
    expect(parseEnv({ ...validEnv, LOCAL_LLM_URL: "http://localhost:11434" }).LOCAL_LLM_URL).toBe(
      "http://localhost:11434",
    );
    expect(() => parseEnv({ ...validEnv, LOCAL_LLM_URL: "not-a-url" })).toThrow(/LOCAL_LLM_URL/);
  });
});
