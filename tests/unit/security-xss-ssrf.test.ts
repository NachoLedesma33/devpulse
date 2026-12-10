// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

import { HtmlAdapter } from "@/lib/collectors/adapters/html";
import { RssAdapter } from "@/lib/collectors/adapters/rss";
import { fetchUrl, isBlockedIp, SsrfError, type DnsLookup } from "@/lib/collectors/http";
import type { FetchContext } from "@/lib/collectors/types";
import { safeExternalUrl, sanitizeExternalText } from "@/lib/security/external-content";

const allowlist = ["example.com"];
const lookupPublic: DnsLookup = async () => ["93.184.216.34"];

function fakeFetch(status = 200, location?: string) {
  return vi.fn(async () => {
    const headers = new Headers();
    if (location) headers.set("location", location);
    return new Response(status >= 300 && status < 400 ? null : "ok", { status, headers });
  }) as unknown as typeof fetch;
}

function opts(overrides: Partial<Parameters<typeof fetchUrl>[1]> = {}) {
  return {
    allowlist,
    lookup: lookupPublic,
    fetchImpl: fakeFetch(),
    ...overrides,
  };
}

describe("SSRF: IPs y hosts bloqueados (F2-01 / F10-04)", () => {
  const blocked = [
    "127.0.0.1",
    "10.1.2.3",
    "172.16.0.1",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "::1",
    "fe80::1",
    "fc00::1",
    "::ffff:127.0.0.1",
    "::ffff:10.0.0.1",
  ];

  it.each(blocked)("isBlockedIp(%s) = true", (ip) => {
    expect(isBlockedIp(ip)).toBe(true);
  });

  it.each(["93.184.216.34", "8.8.8.8", "2606:2800:220:1:248:1893:25c8:1946"])(
    "isBlockedIp(%s) = false (públicas)",
    (ip) => {
      expect(isBlockedIp(ip)).toBe(false);
    },
  );

  it("bloquea una IP privada directa aunque el host esté en el allowlist", async () => {
    await expect(
      fetchUrl("http://10.0.0.1/", opts({ allowlist: ["10.0.0.1"] })),
    ).rejects.toBeInstanceOf(SsrfError);
  });

  it("bloquea DNS rebinding: host permitido que resuelve a privada", async () => {
    await expect(
      fetchUrl("https://example.com/", opts({ lookup: async () => ["127.0.0.1"] })),
    ).rejects.toBeInstanceOf(SsrfError);
  });

  it("bloquea si DNS devuelve una mezcla pública + privada", async () => {
    await expect(
      fetchUrl("https://example.com/", opts({ lookup: async () => ["93.184.216.34", "10.0.0.5"] })),
    ).rejects.toBeInstanceOf(SsrfError);
  });

  it("bloquea un dominio que solo contiene el allowlist como sufijo falso", async () => {
    await expect(fetchUrl("https://notexample.com/", opts())).rejects.toBeInstanceOf(SsrfError);
  });

  it("bloquea protocolos peligrosos", async () => {
    for (const url of ["file:///etc/passwd", "ftp://example.com/x", "javascript:alert(1)"]) {
      await expect(fetchUrl(url, opts())).rejects.toBeInstanceOf(SsrfError);
    }
  });

  it("bloquea un redirect a la metadata de la nube", async () => {
    await expect(
      fetchUrl(
        "https://example.com/",
        opts({ fetchImpl: fakeFetch(302, "http://169.254.169.254/latest/meta-data/") }),
      ),
    ).rejects.toBeInstanceOf(SsrfError);
  });

  it("bloquea cadenas de más de 5 redirects", async () => {
    let hop = 0;
    const fetchImpl = (async () => {
      hop += 1;
      return new Response(null, {
        status: 302,
        headers: { location: `https://example.com/hop-${hop}` },
      });
    }) as unknown as typeof fetch;
    await expect(fetchUrl("https://example.com/", opts({ fetchImpl }))).rejects.toBeInstanceOf(
      SsrfError,
    );
  });

  it("un host permitido sin registros DNS se bloquea", async () => {
    await expect(
      fetchUrl("https://example.com/", opts({ lookup: async () => [] })),
    ).rejects.toBeInstanceOf(SsrfError);
  });
});

describe("sanitizeExternalText (F10-04)", () => {
  it("elimina bloques script/style/iframe", () => {
    const input = "<script>alert(1)</script>Hola<style>b{}</style><iframe src=x></iframe> mundo";
    expect(sanitizeExternalText(input)).toBe("Hola mundo");
  });

  it("elimina tags pero conserva el texto", () => {
    expect(sanitizeExternalText("<b>Nuevo</b> <i>release</i>")).toBe("Nuevo release");
  });

  it("elimina handlers y tags codificados", () => {
    const out = sanitizeExternalText('&lt;img src=x onerror="alert(1)"&gt;texto');
    expect(out).toBe("texto");
  });

  it("quita comentarios y caracteres de control", () => {
    const out = sanitizeExternalText("a<!-- oculto -->b\u0000\u0007c\u001bd");
    expect(out).toBe("a b c d");
  });

  it("recorta textos enormes", () => {
    expect(sanitizeExternalText("x".repeat(10_000)).length).toBe(5_000);
  });
});

describe("safeExternalUrl (F10-04)", () => {
  it("acepta http(s) normales", () => {
    expect(safeExternalUrl("https://example.com/a?b=1")).toBe("https://example.com/a?b=1");
    expect(safeExternalUrl("http://example.com")).toBe("http://example.com/");
  });

  it.each([
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "java\nscript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "file:///etc/passwd",
    "vbscript:msgbox(1)",
    "ht tp://example.com",
  ])("rechaza %s", (url) => {
    expect(safeExternalUrl(url)).toBeNull();
  });

  it("rechaza credenciales embebidas y vacíos", () => {
    expect(safeExternalUrl("https://user:pass@example.com/")).toBeNull();
    expect(safeExternalUrl("")).toBeNull();
    expect(safeExternalUrl(null)).toBeNull();
    expect(safeExternalUrl(undefined)).toBeNull();
  });

  it("rechaza URLs desmesuradas", () => {
    expect(safeExternalUrl(`https://example.com/${"a".repeat(3_000)}`)).toBeNull();
  });
});

function htmlContext(body: string): FetchContext {
  return {
    allowlist,
    timeoutMs: 10_000,
    maxBytes: 2 * 1024 * 1024,
    userAgent: "DevPulse/1.0",
    now: new Date("2026-12-08T00:00:00Z"),
    fetch: async () => ({
      status: 200,
      headers: {},
      body,
      url: "https://example.com/",
      truncated: false,
    }),
  };
}

describe("adaptadores: HTML externo sucio (F10-04)", () => {
  it("HtmlAdapter descarta link javascript: y limpia título/summary", async () => {
    const html = `<article class="entry" data-id="evil"><h2 class="entry-title">A &lt;script&gt;alert(1)&lt;/script&gt;</h2><a class="entry-link" href="javascript:alert(1)">x</a><p class="entry-summary">&lt;img src=x onerror=alert(1)&gt;ok</p></article>`;
    const adapter = new HtmlAdapter({
      id: "evil",
      kind: "html",
      url: "https://example.com/",
      selectors: {
        item: "article.entry",
        title: "h2.entry-title",
        link: "a.entry-link",
        summary: "p.entry-summary",
        idAttr: "data-id",
      },
    });
    const [doc] = await adapter.fetch(htmlContext(html));
    const normalized = await adapter.normalize(doc!);
    expect(normalized.canonicalUrl).toBeUndefined();
    expect(normalized.title).not.toContain("<script>");
    expect(normalized.summary).toBe("ok");
  });

  it("RssAdapter limpia HTML dentro de CDATA y descarta links peligrosos", async () => {
    const xml = `<rss><channel><item><title>Release</title><link>javascript:alert(1)</link><guid>r1</guid><description><![CDATA[<script>alert(1)</script>Texto <b>seguro</b>]]></description></item></channel></rss>`;
    const adapter = new RssAdapter({
      id: "evil-rss",
      kind: "rss",
      url: "https://example.com/f.xml",
    });
    const [doc] = await adapter.fetch(htmlContext(xml));
    const normalized = await adapter.normalize(doc!);
    expect(normalized.canonicalUrl).toBeUndefined();
    expect(normalized.summary).toBe("Texto seguro");
    expect(normalized.externalKey).toBe("r1");
  });
});
