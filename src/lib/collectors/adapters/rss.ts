import { safeExternalUrl, sanitizeExternalText } from "@/lib/security/external-content";

import { BaseAdapter, type AdapterConfig } from "../base-adapter";
import { toEpochMs } from "../normalizer";
import type { FetchContext, NormalizedDraft, RawDocument } from "../types";

export interface RssAdapterConfig extends AdapterConfig {
  /** `entity_type` de los documentos; por defecto `feed_item`. */
  entityType?: string;
}

/** Desenvuelve un bloque `<![CDATA[...]]>` (si lo hay). */
function unwrapCdata(value: string): string {
  const match = /^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/.exec(value);
  return match ? (match[1] ?? "") : value;
}

/** Decodifica entidades XML comunes y numéricas. */
function decodeEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number.parseInt(dec, 10)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

/** Bloques `<tag>...</tag>` (con atributos opcionales) de un documento. */
function extractBlocks(xml: string, tag: string): string[] {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "gi");
  const out: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = re.exec(xml)) !== null) {
    out.push(match[1] ?? "");
  }
  return out;
}

/** Texto del primer `<tag>...</tag>`, sin CDATA y con entidades decodificadas. */
function extractText(block: string, tag: string): string | undefined {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i");
  const match = re.exec(block);
  if (!match) return undefined;
  const raw = decodeEntities(unwrapCdata(match[1] ?? "")).trim();
  return raw.length > 0 ? raw : undefined;
}

/** Valor de un atributo en una etiqueta (para `<link href="..."/>` de Atom). */
function extractAttr(block: string, tag: string, attr: string): string | undefined {
  const re = new RegExp(`<${tag}\\b[^>]*\\b${attr}\\s*=\\s*["']([^"']+)["'][^>]*>`, "i");
  const match = re.exec(block);
  return match?.[1] ? decodeEntities(match[1]) : undefined;
}

/** Extrae los ítems de un feed RSS (`<item>`) o Atom (`<entry>`). */
function itemsFromFeed(xml: string): string[] {
  const rss = extractBlocks(xml, "item");
  return rss.length > 0 ? rss : extractBlocks(xml, "entry");
}

/**
 * Adaptador RSS/Atom (F2-04).
 *
 * Cada ítem es un `RawDocument`. Las fechas (RFC-822 de RSS o ISO de Atom) se
 * normalizan a epoch ms UTC con `toEpochMs`; un ítem sin fecha no rompe (queda
 * `publishedAt` indefinido). Solo parsea XML de feed, nunca HTML arbitrario.
 */
export class RssAdapter extends BaseAdapter {
  private readonly entityType: string;

  constructor(config: RssAdapterConfig) {
    super(config);
    this.entityType = config.entityType ?? "feed_item";
  }

  override async fetch(ctx: FetchContext): Promise<RawDocument[]> {
    const res = await ctx.fetch(this.url);
    if (res.status < 200 || res.status >= 300) {
      return [];
    }

    const fetchedAt = ctx.now.getTime();
    return itemsFromFeed(res.body).map((item) => ({
      url: res.url,
      status: res.status,
      headers: res.headers,
      body: item,
      fetchedAt,
    }));
  }

  protected toNormalized(doc: RawDocument): NormalizedDraft {
    const link =
      safeExternalUrl(extractText(doc.body, "link") ?? extractAttr(doc.body, "link", "href")) ??
      undefined;
    const guid = extractText(doc.body, "guid") ?? extractText(doc.body, "id");
    const title = sanitizeExternalText(extractText(doc.body, "title") ?? "") || "(sin título)";
    const summaryRaw =
      extractText(doc.body, "description") ??
      extractText(doc.body, "summary") ??
      extractText(doc.body, "content");
    const summary = summaryRaw ? sanitizeExternalText(summaryRaw) || undefined : undefined;
    const dateRaw =
      extractText(doc.body, "pubDate") ??
      extractText(doc.body, "published") ??
      extractText(doc.body, "updated");

    const externalKey = (guid ?? link ?? title).trim();

    return {
      entityType: this.entityType,
      externalKey,
      canonicalUrl: link,
      title,
      summary,
      publishedAt: toEpochMs(dateRaw),
      fields: { guid: guid ?? null, source: "rss" },
    };
  }
}
