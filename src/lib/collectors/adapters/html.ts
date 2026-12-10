import { safeExternalUrl, sanitizeExternalText } from "@/lib/security/external-content";

import { BaseAdapter, type AdapterConfig } from "../base-adapter";
import { toEpochMs } from "../normalizer";
import type { FetchContext, NormalizedDraft, RawDocument } from "../types";

/**
 * Selectores declarativos para un origen HTML (F2-05).
 * Nunca se "extrae todo el texto": solo se leen nodos explícitamente declarados.
 */
export interface HtmlSelectors {
  /** Selector CSS del bloque de cada ítem (repetible). */
  item: string;
  title: string;
  link?: string;
  /** Selector del nodo que contiene la fecha (texto o atributo `datetime`). */
  date?: string;
  /** Atributo del nodo de fecha a leer (p. ej. `datetime`). Por defecto: texto. */
  dateAttr?: string;
  summary?: string;
  /** Atributo que contiene la clave externa (en el bloque del ítem). */
  idAttr?: string;
}

export interface HtmlAdapterConfig extends AdapterConfig {
  entityType?: string;
  selectors: HtmlSelectors;
}

function decodeEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number.parseInt(dec, 10)))
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function stripTags(html: string): string {
  return decodeEntities(
    html
      .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
      .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " "),
  ).trim();
}

function escapeRe(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Primer bloque que matchea el selector (tag + class/id opcional). */
function matchBlock(html: string, selector: string): RegExpMatchArray | null {
  const { tag, cls, id } = parseSelector(selector);
  const clsRe = cls ? `[^>]*\\bclass\\s*=\\s*["'][^"']*\\b${escapeRe(cls)}\\b[^"']*["']` : "";
  const idRe = id ? `[^>]*\\bid\\s*=\\s*["']${escapeRe(id)}["']` : "";
  const re = new RegExp(`<(${tag})\\b${idRe}${clsRe}[^>]*>([\\s\\S]*?)<\\/\\1>`, "i");
  return re.exec(html);
}

function parseSelector(selector: string): {
  tag: string;
  cls?: string | undefined;
  id?: string | undefined;
} {
  const trimmed = selector.trim();
  const idMatch = /#([A-Za-z0-9_-]+)/.exec(trimmed);
  const classMatch = /\.([A-Za-z0-9_-]+)/.exec(trimmed);
  const tag = trimmed.match(/^[A-Za-z][A-Za-z0-9-]*/)?.[0] ?? "[A-Za-z][A-Za-z0-9-]*";
  return { tag, cls: classMatch?.[1], id: idMatch?.[1] };
}

/** Todos los bloques que matchean el selector de ítem. */
function extractBlocks(html: string, selector: string): string[] {
  const { tag, cls, id } = parseSelector(selector);
  const clsRe = cls ? `[^>]*\\bclass\\s*=\\s*["'][^"']*\\b${escapeRe(cls)}\\b[^"']*["']` : "";
  const idRe = id ? `[^>]*\\bid\\s*=\\s*["']${escapeRe(id)}["']` : "";
  const re = new RegExp(`<(${tag})\\b${idRe}${clsRe}[^>]*>([\\s\\S]*?)<\\/\\1>`, "gi");
  const out: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    out.push(m[0] ?? "");
  }
  return out;
}

function readAttr(block: string, attr: string): string | undefined {
  const re = new RegExp(`\\b${escapeRe(attr)}\\s*=\\s*["']([^"']+)["']`, "i");
  const m = re.exec(block);
  return m?.[1] ? decodeEntities(m[1]).trim() : undefined;
}

function selectText(block: string, selector: string): string | undefined {
  const found = matchBlock(block, selector);
  if (!found) return undefined;
  const text = stripTags(found[2] ?? "");
  return text.length > 0 ? text : undefined;
}

function selectAttr(block: string, selector: string, attr: string): string | undefined {
  const found = matchBlock(block, selector);
  if (!found) return undefined;
  return readAttr(found[0] ?? "", attr);
}

/** Link declarado: texto/atributo href del selector `link`. */
function selectLink(block: string, selector: string | undefined): string | undefined {
  if (!selector) return undefined;
  const found = matchBlock(block, selector);
  if (!found) return undefined;
  return (
    readAttr(found[0] ?? "", "href") ??
    (() => {
      const text = stripTags(found[2] ?? "");
      return /^https?:\/\//i.test(text) ? text : undefined;
    })()
  );
}

/**
 * Adaptador HTML genérico (F2-05).
 *
 * Solo selectores declarativos por fuente (tag + class/id simples). Nunca
 * "extrae todo el texto". Cada ítem declarado produce un `RawDocument`.
 */
export class HtmlAdapter extends BaseAdapter {
  private readonly entityType: string;
  private readonly selectors: HtmlSelectors;

  constructor(config: HtmlAdapterConfig) {
    super(config);
    this.entityType = config.entityType ?? "page_item";
    this.selectors = config.selectors;
  }

  override async fetch(ctx: FetchContext): Promise<RawDocument[]> {
    const res = await ctx.fetch(this.url);
    if (res.status < 200 || res.status >= 300) {
      return [];
    }
    const fetchedAt = ctx.now.getTime();
    return extractBlocks(res.body, this.selectors.item).map((block) => ({
      url: res.url,
      status: res.status,
      headers: res.headers,
      body: block,
      fetchedAt,
    }));
  }

  protected toNormalized(doc: RawDocument): NormalizedDraft {
    const block = doc.body;
    const title =
      sanitizeExternalText(selectText(block, this.selectors.title) ?? "") || "(sin título)";
    const link = safeExternalUrl(selectLink(block, this.selectors.link)) ?? undefined;
    const summary = this.selectors.summary
      ? sanitizeExternalText(selectText(block, this.selectors.summary) ?? "") || undefined
      : undefined;
    const dateRaw = this.selectors.date
      ? this.selectors.dateAttr
        ? selectAttr(block, this.selectors.date, this.selectors.dateAttr)
        : selectText(block, this.selectors.date)
      : undefined;
    const externalKey =
      (this.selectors.idAttr ? readAttr(block, this.selectors.idAttr) : undefined) ?? link ?? title;

    return {
      entityType: this.entityType,
      externalKey,
      canonicalUrl: link,
      title,
      summary,
      publishedAt: toEpochMs(dateRaw),
      fields: { source: "html" },
    };
  }
}
