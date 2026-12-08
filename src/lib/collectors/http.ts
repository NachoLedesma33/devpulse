import { lookup as dnsLookup } from "node:dns/promises";
import { isIP } from "node:net";

/**
 * Cliente HTTP del core (IMPLEMENTATION_PLAN §2.1).
 *
 * Aplica, antes de cada request (y en cada redirect):
 * - allowlist de hosts por fuente,
 * - bloqueo de IP privadas/link-local/loopback resolviendo DNS (no solo hostname),
 * - timeout y tope de bytes,
 * - User-Agent identificable,
 * - no lanza por 4xx/5xx (el adaptador decide); sí lanza por violación SSRF.
 */

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_BYTES = 2 * 1024 * 1024;
const DEFAULT_USER_AGENT = "DevPulse/1.0 (+https://github.com/NachoLedesma33/devpulse)";
const MAX_REDIRECTS = 5;

export type DnsLookup = (hostname: string) => Promise<string[]>;

export type SsrfReason = "protocol" | "host" | "dns" | "ip" | "redirects";

export class SsrfError extends Error {
  constructor(
    public readonly reason: SsrfReason,
    public readonly target: string,
  ) {
    super(`Petición bloqueada (${reason}): ${target}`);
    this.name = "SsrfError";
  }
}

export interface HttpClientOptions {
  allowlist: readonly string[];
  timeoutMs?: number;
  maxBytes?: number;
  userAgent?: string;
  lookup?: DnsLookup;
  fetchImpl?: typeof fetch;
}

export interface HttpResult {
  status: number;
  headers: Record<string, string>;
  body: string;
  url: string;
  truncated: boolean;
}

const defaultLookup: DnsLookup = async (hostname) => {
  const records = await dnsLookup(hostname, { all: true });
  return records.map((r) => r.address);
};

/** Host permitido si coincide exacto o es subdominio del allowlist. */
export function isAllowedHost(hostname: string, allowlist: readonly string[]): boolean {
  const host = hostname.toLowerCase();
  return allowlist.some((entry) => {
    const domain = entry.toLowerCase();
    return host === domain || host.endsWith(`.${domain}`);
  });
}

/** ¿La IP es privada / loopback / link-local / reservada? */
export function isBlockedIp(ip: string): boolean {
  const kind = isIP(ip);
  if (kind === 4) {
    const [a = -1, b = -1] = ip.split(".").map(Number);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // link-local
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 192 && b === 0) return true; // 192.0.0.0/24
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast + reservado
    return false;
  }
  if (kind === 6) {
    const lower = ip.toLowerCase();
    if (lower === "::1" || lower === "::") return true;
    if (lower.startsWith("fe80")) return true; // link-local
    if (lower.startsWith("fc") || lower.startsWith("fd")) return true; // ULA
    if (lower.startsWith("::ffff:")) {
      const mapped = lower.slice("::ffff:".length);
      if (isIP(mapped) === 4) return isBlockedIp(mapped);
    }
    return false;
  }
  return true; // desconocido ⇒ bloquear
}

async function assertSafeHost(
  hostname: string,
  allowlist: readonly string[],
  lookup: DnsLookup,
): Promise<void> {
  if (!isAllowedHost(hostname, allowlist)) {
    throw new SsrfError("host", hostname);
  }
  if (isIP(hostname)) {
    if (isBlockedIp(hostname)) throw new SsrfError("ip", hostname);
    return;
  }
  const addresses = await lookup(hostname);
  if (addresses.length === 0) throw new SsrfError("dns", hostname);
  for (const address of addresses) {
    if (isBlockedIp(address)) throw new SsrfError("ip", address);
  }
}

async function readCapped(
  response: Response,
  maxBytes: number,
): Promise<{ body: string; truncated: boolean }> {
  const reader = response.body?.getReader();
  if (!reader) {
    const text = await response.text();
    const bytes = Buffer.from(text, "utf8");
    if (bytes.length <= maxBytes) return { body: text, truncated: false };
    return { body: bytes.subarray(0, maxBytes).toString("utf8"), truncated: true };
  }

  const chunks: Buffer[] = [];
  let total = 0;
  let truncated = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      const keep = value.subarray(0, value.byteLength - (total - maxBytes));
      chunks.push(Buffer.from(keep));
      truncated = true;
      try {
        await reader.cancel();
      } catch {
        // ignore
      }
      break;
    }
    chunks.push(Buffer.from(value));
  }
  return { body: Buffer.concat(chunks).toString("utf8"), truncated };
}

async function toResult(response: Response, url: string, maxBytes: number): Promise<HttpResult> {
  const { body, truncated } = await readCapped(response, maxBytes);
  return {
    status: response.status,
    headers: Object.fromEntries(response.headers.entries()),
    body,
    url,
    truncated,
  };
}

export async function fetchUrl(rawUrl: string, options: HttpClientOptions): Promise<HttpResult> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const userAgent = options.userAgent ?? DEFAULT_USER_AGENT;
  const lookup = options.lookup ?? defaultLookup;
  const fetchImpl = options.fetchImpl ?? fetch;

  let current = new URL(rawUrl);

  for (let redirects = 0; ; redirects++) {
    if (current.protocol !== "http:" && current.protocol !== "https:") {
      throw new SsrfError("protocol", current.href);
    }
    await assertSafeHost(current.hostname, options.allowlist, lookup);

    const response = await fetchImpl(current.href, {
      redirect: "manual",
      headers: { "user-agent": userAgent },
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) {
        return toResult(response, current.href, maxBytes);
      }
      if (redirects >= MAX_REDIRECTS) {
        throw new SsrfError("redirects", current.href);
      }
      current = new URL(location, current.href);
      continue;
    }

    return toResult(response, current.href, maxBytes);
  }
}
