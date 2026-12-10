import { describe, expect, it } from "vitest";

import {
  ADMIN_SESSION_TTL_MS,
  buildSessionCookie,
  clearSessionCookie,
  createRateLimiter,
  hashPassword,
  signSession,
  verifyPassword,
  verifySession,
} from "@/lib/security/admin-auth";

const SECRET = "s".repeat(32);

describe("hashPassword / verifyPassword (F10-01)", () => {
  it("acepta la contraseña correcta", async () => {
    const stored = await hashPassword("clave-segura");
    expect(stored.startsWith("scrypt:")).toBe(true);
    await expect(verifyPassword("clave-segura", stored)).resolves.toBe(true);
  });

  it("rechaza la contraseña incorrecta", async () => {
    const stored = await hashPassword("clave-segura");
    await expect(verifyPassword("otra", stored)).resolves.toBe(false);
  });

  it("usa sal aleatoria: dos hashes difieren", async () => {
    const a = await hashPassword("x");
    const b = await hashPassword("x");
    expect(a).not.toBe(b);
  });

  it("rechaza un hash malformado sin lanzar", async () => {
    await expect(verifyPassword("x", "scrypt:test")).resolves.toBe(false);
    await expect(verifyPassword("x", "plain:x")).resolves.toBe(false);
    await expect(verifyPassword("x", "scrypt:aa:zz")).resolves.toBe(false);
  });
});

describe("sesión firmada (F10-01)", () => {
  it("una sesión válida se verifica", () => {
    const token = signSession(SECRET, 1_000);
    expect(verifySession(token, SECRET, 1_001)).toBe(true);
  });

  it("rechaza firma manipulada", () => {
    const token = signSession(SECRET, 1_000);
    const tampered = `${token.slice(0, -2)}xx`;
    expect(verifySession(tampered, SECRET, 1_001)).toBe(false);
    expect(verifySession(token, "otro-secreto-de-32-caracteres!!!", 1_001)).toBe(false);
  });

  it("rechaza una sesión expirada", () => {
    const token = signSession(SECRET, 1_000, ADMIN_SESSION_TTL_MS);
    expect(verifySession(token, SECRET, 1_000 + ADMIN_SESSION_TTL_MS)).toBe(false);
  });

  it("rechaza tokens vacíos o malformados", () => {
    expect(verifySession(null, SECRET)).toBe(false);
    expect(verifySession("", SECRET)).toBe(false);
    expect(verifySession("v1.123", SECRET)).toBe(false);
    expect(verifySession("v2.9999999999999.abc", SECRET)).toBe(false);
  });

  it("emite cookie HttpOnly con Max-Age", () => {
    const cookie = buildSessionCookie(SECRET, 1_000, { secure: true });
    expect(cookie).toContain("dp_admin_session=");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Secure");
    expect(cookie).toContain("Max-Age=28800");
  });

  it("la cookie de logout caduca el cookie", () => {
    const cookie = clearSessionCookie({ secure: false });
    expect(cookie).toContain("Max-Age=0");
    expect(cookie).not.toContain("Secure");
  });
});

describe("rate limit de login (F10-01)", () => {
  it("bloquea tras 5 fallos sin superar el límite", () => {
    const limiter = createRateLimiter({ maxFailures: 5, windowMs: 60_000 });
    const key = "203.0.113.9";

    for (let i = 0; i < 4; i++) {
      limiter.recordFailure(key, 1_000 + i);
      expect(limiter.check(key, 1_000 + i).blocked).toBe(false);
    }
    limiter.recordFailure(key, 1_004);
    expect(limiter.check(key, 1_004).blocked).toBe(true);
  });

  it("el 6º intento reporta Retry-After positivo", () => {
    const limiter = createRateLimiter({ maxFailures: 5, windowMs: 60_000 });
    for (let i = 0; i < 5; i++) limiter.recordFailure("ip", 1_000);
    const state = limiter.check("ip", 1_000);
    expect(state.blocked).toBe(true);
    expect(state.retryAfterMs).toBeGreaterThan(0);
    expect(state.retryAfterMs).toBeLessThanOrEqual(60_000);
  });

  it("se desbloquea al vencer la ventana", () => {
    const limiter = createRateLimiter({ maxFailures: 5, windowMs: 1_000 });
    for (let i = 0; i < 5; i++) limiter.recordFailure("ip", 1_000);
    expect(limiter.check("ip", 1_500).blocked).toBe(true);
    expect(limiter.check("ip", 2_001).blocked).toBe(false);
  });

  it("un login exitoso limpia los fallos", () => {
    const limiter = createRateLimiter({ maxFailures: 5, windowMs: 60_000 });
    for (let i = 0; i < 5; i++) limiter.recordFailure("ip", 1_000);
    expect(limiter.check("ip", 1_000).blocked).toBe(true);
    limiter.reset("ip");
    expect(limiter.check("ip", 1_000).blocked).toBe(false);
  });

  it("las claves son independientes", () => {
    const limiter = createRateLimiter({ maxFailures: 5, windowMs: 60_000 });
    for (let i = 0; i < 5; i++) limiter.recordFailure("a", 1_000);
    expect(limiter.check("a", 1_000).blocked).toBe(true);
    expect(limiter.check("b", 1_000).blocked).toBe(false);
  });
});
