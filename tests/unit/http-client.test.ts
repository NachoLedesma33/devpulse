// @vitest-environment node
import { describe, expect, it } from "vitest";

import { SsrfError, fetchUrl, isAllowedHost, isBlockedIp } from "@/lib/collectors/http";

const okFetch = (body: string, init: ResponseInit = {}) =>
  ({
    fetchImpl: (async () => new Response(body, { status: 200, ...init })) as typeof fetch,
  }) as const;

const lookupFor = (addresses: string[]) =>
  (async () => addresses) as Parameters<typeof fetchUrl>[1]["lookup"] as never;

describe("cliente HTTP + SSRF guard (F2-01)", () => {
  it("isAllowedHost acepta exacto y subdominios del allowlist", () => {
    expect(isAllowedHost("api.github.com", ["github.com"])).toBe(true);
    expect(isAllowedHost("github.com", ["github.com"])).toBe(true);
    expect(isAllowedHost("evilgithub.com", ["github.com"])).toBe(false);
    expect(isAllowedHost("api.github.com.evil.com", ["github.com"])).toBe(false);
  });

  it("isBlockedIp bloquea rangos privados/loopback/link-local", () => {
    for (const ip of [
      "127.0.0.1",
      "10.1.2.3",
      "192.168.0.1",
      "169.254.1.1",
      "172.16.0.1",
      "::1",
      "fe80::1",
      "fc00::1",
    ]) {
      expect(isBlockedIp(ip)).toBe(true);
    }
    for (const ip of ["8.8.8.8", "1.1.1.1", "2606:4700:4700::1111"]) {
      expect(isBlockedIp(ip)).toBe(false);
    }
  });

  it("rechaza host fuera del allowlist antes de pedir", async () => {
    await expect(
      fetchUrl("https://evil.com/data", {
        allowlist: ["github.com"],
        fetchImpl: (() => {
          throw new Error("no debería llamarse");
        }) as unknown as typeof fetch,
        lookup: lookupFor([]),
      }),
    ).rejects.toThrow(SsrfError);
  });

  it("rechaza host que resuelve a IP privada (DNS rebinding)", async () => {
    await expect(
      fetchUrl("https://api.github.com/x", {
        allowlist: ["github.com"],
        fetchImpl: (() => {
          throw new Error("no debería llamarse");
        }) as unknown as typeof fetch,
        lookup: lookupFor(["127.0.0.1"]),
      }),
    ).rejects.toMatchObject({ reason: "ip" });
  });

  it("rechaza protocolos no http(s)", async () => {
    await expect(
      fetchUrl("ftp://api.github.com/x", { allowlist: ["github.com"] }),
    ).rejects.toMatchObject({ reason: "protocol" });
  });

  it("devuelve status/body sin lanzar por 4xx/5xx", async () => {
    const res = await fetchUrl("https://api.github.com/x", {
      allowlist: ["github.com"],
      lookup: lookupFor(["8.8.8.8"]),
      fetchImpl: (async () => new Response("nope", { status: 404 })) as unknown as typeof fetch,
    });
    expect(res.status).toBe(404);
    expect(res.body).toBe("nope");
    expect(res.truncated).toBe(false);
  });

  it("sigue redirects dentro del allowlist y valida cada salto", async () => {
    const fetchImpl = (async (url: string | URL | Request) => {
      const href = String(url);
      if (href.endsWith("/a")) {
        return new Response(null, { status: 302, headers: { location: "/b" } });
      }
      return new Response("final", { status: 200 });
    }) as unknown as typeof fetch;

    const res = await fetchUrl("https://api.github.com/a", {
      allowlist: ["github.com"],
      lookup: lookupFor(["8.8.8.8"]),
      fetchImpl,
    });
    expect(res.status).toBe(200);
    expect(res.body).toBe("final");
    expect(res.url).toBe("https://api.github.com/b");
  });

  it("bloquea un redirect que sale del allowlist", async () => {
    const fetchImpl = (async () =>
      new Response(null, {
        status: 302,
        headers: { location: "https://evil.com/steal" },
      })) as unknown as typeof fetch;

    await expect(
      fetchUrl("https://api.github.com/a", {
        allowlist: ["github.com"],
        lookup: lookupFor(["8.8.8.8"]),
        fetchImpl,
      }),
    ).rejects.toMatchObject({ reason: "host" });
  });

  it("corta el body al superar maxBytes", async () => {
    const big = "x".repeat(5000);
    const res = await fetchUrl("https://api.github.com/x", {
      allowlist: ["github.com"],
      lookup: lookupFor(["8.8.8.8"]),
      maxBytes: 1000,
      ...okFetch(big),
    });
    expect(res.truncated).toBe(true);
    expect(res.body.length).toBe(1000);
  });

  it("manda un User-Agent identificable", async () => {
    let seen = "";
    const fetchImpl = (async (_url: unknown, init?: RequestInit) => {
      seen = new Headers(init?.headers).get("user-agent") ?? "";
      return new Response("ok", { status: 200 });
    }) as unknown as typeof fetch;

    await fetchUrl("https://api.github.com/x", {
      allowlist: ["github.com"],
      lookup: lookupFor(["8.8.8.8"]),
      fetchImpl,
    });
    expect(seen).toMatch(/^DevPulse\//);
  });
});
