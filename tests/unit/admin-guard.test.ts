// @vitest-environment node
import { describe, expect, it } from "vitest";

import { ADMIN_SESSION_COOKIE, signSession } from "@/lib/security/admin-auth";
import {
  isAdminRequest,
  isSameOrigin,
  readCookie,
  requireAdmin,
  requireAdminMutation,
  requireSameOrigin,
} from "@/lib/security/admin-guard";

const SECRET = "s".repeat(32);
const HOST = "app.example.com";

interface RequestOptions {
  cookie?: string;
  origin?: string;
  host?: string;
}

function request(method: string, options: RequestOptions = {}): Request {
  const headers = new Headers();
  headers.set("host", options.host ?? HOST);
  if (options.cookie) headers.set("cookie", options.cookie);
  if (options.origin) headers.set("origin", options.origin);
  return new Request(`https://${HOST}/api/admin/session`, { method, headers });
}

function sessionCookie(now = 1_000): string {
  return `${ADMIN_SESSION_COOKIE}=${signSession(SECRET, now)}`;
}

describe("readCookie", () => {
  it("encuentra la cookie entre varias", () => {
    expect(readCookie("a=1; dp_admin_session=abc; b=2", "dp_admin_session")).toBe("abc");
  });

  it("devuelve null si falta o está vacía", () => {
    expect(readCookie(null, "dp_admin_session")).toBeNull();
    expect(readCookie("otra=1", "dp_admin_session")).toBeNull();
    expect(readCookie("dp_admin_session=", "dp_admin_session")).toBeNull();
    expect(readCookie("sin-igual", "dp_admin_session")).toBeNull();
  });
});

describe("isAdminRequest (F10-02)", () => {
  it("sin cookie ⇒ false", () => {
    expect(isAdminRequest(request("GET"), { secret: SECRET })).toBe(false);
  });

  it("con sesión firmada válida ⇒ true", () => {
    expect(
      isAdminRequest(request("GET", { cookie: sessionCookie() }), {
        secret: SECRET,
        now: 1_001,
      }),
    ).toBe(true);
  });

  it("con cookie manipulada ⇒ false", () => {
    const cookie = `${sessionCookie().slice(0, -2)}xx`;
    expect(isAdminRequest(request("GET", { cookie }), { secret: SECRET, now: 1_001 })).toBe(false);
  });

  it("sin ADMIN_SECRET configurado ⇒ false", () => {
    const saved = process.env.ADMIN_SECRET;
    delete process.env.ADMIN_SECRET;
    try {
      expect(isAdminRequest(request("GET", { cookie: sessionCookie() }))).toBe(false);
    } finally {
      if (saved !== undefined) process.env.ADMIN_SECRET = saved;
    }
  });
});

describe("isSameOrigin (F10-02)", () => {
  it("GET sin Origin se permite", () => {
    expect(isSameOrigin(request("GET"))).toBe(true);
  });

  it("mutación sin Origin se rechaza", () => {
    expect(isSameOrigin(request("POST"))).toBe(false);
    expect(isSameOrigin(request("DELETE"))).toBe(false);
  });

  it("mutación desde el mismo host se permite", () => {
    expect(isSameOrigin(request("POST", { origin: `https://${HOST}` }))).toBe(true);
  });

  it("mutación desde otro host se rechaza", () => {
    expect(isSameOrigin(request("POST", { origin: "https://evil.example" }))).toBe(false);
  });

  it("Origin malformado se rechaza", () => {
    expect(isSameOrigin(request("POST", { origin: "not-a-url" }))).toBe(false);
  });

  it("respeta allowedOrigins explícitos", () => {
    expect(
      isSameOrigin(request("POST", { origin: "https://preview.example" }), {
        allowedOrigins: ["https://preview.example"],
      }),
    ).toBe(true);
  });

  it("usa x-forwarded-host cuando el proxy lo agrega", () => {
    const headers = new Headers({ origin: `https://${HOST}`, "x-forwarded-host": HOST });
    const proxied = new Request("https://internal/api/admin/session", { method: "POST", headers });
    expect(isSameOrigin(proxied)).toBe(true);
  });
});

describe("guards combinados", () => {
  it("requireAdmin: 401 sin sesión, null con sesión", () => {
    expect(requireAdmin(request("GET"), { secret: SECRET })?.status).toBe(401);
    expect(
      requireAdmin(request("GET", { cookie: sessionCookie() }), { secret: SECRET, now: 1_001 }),
    ).toBeNull();
  });

  it("requireSameOrigin: 403 en mutación externa", () => {
    expect(requireSameOrigin(request("POST", { origin: "https://evil.example" }))?.status).toBe(
      403,
    );
  });

  it("requireAdminMutation: exige sesión y origen", () => {
    const valid = { secret: SECRET, now: 1_001 };
    expect(
      requireAdminMutation(
        request("POST", { cookie: sessionCookie(), origin: `https://${HOST}` }),
        valid,
      ),
    ).toBeNull();
    expect(
      requireAdminMutation(request("POST", { origin: `https://${HOST}` }), valid)?.status,
    ).toBe(401);
    expect(requireAdminMutation(request("POST", { cookie: sessionCookie() }), valid)?.status).toBe(
      403,
    );
  });
});
