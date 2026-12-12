import { PAGE_SEO, SITE_NAME, SITE_URL } from "@/seo";
import { CHANGE_TYPE_LABELS } from "@/lib/changes/labels";
import { getDb } from "@/lib/db/client";
import { searchChanges } from "@/lib/db/repositories";

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

/** RSS público de lectura: últimos cambios detectados (mismo criterio que el feed web). */
export async function GET() {
  try {
    const rows = await searchChanges(getDb(), { limit: 20 });
    const items = rows
      .map(({ change, entity }) => {
        const label = CHANGE_TYPE_LABELS[change.changeType as keyof typeof CHANGE_TYPE_LABELS];
        const link = `${SITE_URL}/feed/${change.id}`;
        const description = (
          change.summary ?? `${label} en ${entity.externalKey} (${entity.platformId}).`
        ).slice(0, 280);
        return [
          "    <item>",
          `      <title>${escapeXml(`${label} · ${entity.externalKey}`)}</title>`,
          `      <link>${escapeXml(link)}</link>`,
          `      <guid isPermaLink="true">${escapeXml(link)}</guid>`,
          `      <pubDate>${change.detectedAt.toUTCString()}</pubDate>`,
          `      <category>${escapeXml(change.changeType)}</category>`,
          `      <category>${escapeXml(change.severity)}</category>`,
          `      <description>${escapeXml(description)}</description>`,
          "    </item>",
        ].join("\n");
      })
      .join("\n");
    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<rss version="2.0">',
      "  <channel>",
      `    <title>${escapeXml(`${SITE_NAME} — ${PAGE_SEO.feed.title}`)}</title>`,
      `    <link>${escapeXml(`${SITE_URL}/feed`)}</link>`,
      `    <description>${escapeXml(PAGE_SEO.feed.description)}</description>`,
      "    <language>es-AR</language>",
      `    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>`,
      items,
      "  </channel>",
      "</rss>",
      "",
    ].join("\n");
    return new Response(xml, {
      headers: {
        "Content-Type": "application/rss+xml; charset=utf-8",
        "Cache-Control": "public, max-age=300, stale-while-revalidate=1800",
      },
    });
  } catch {
    return new Response("unavailable", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
}
