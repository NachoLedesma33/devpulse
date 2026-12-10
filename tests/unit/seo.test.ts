// @vitest-environment node
import { describe, expect, it } from "vitest";

import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { detailMetadata, INDEXABLE_PATHS, PAGE_SEO, pageMetadata, SITE_URL } from "@/seo";

function toArray(value: string | string[] | undefined): string[] {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

describe("metadata y SEO (F10-05)", () => {
  it("los títulos de página son únicos", () => {
    const titles = Object.values(PAGE_SEO).map((entry) => entry.title);
    expect(new Set(titles).size).toBe(titles.length);
  });

  it("las rutas son únicas y absolutas", () => {
    const paths = Object.values(PAGE_SEO).map((entry) => entry.path);
    expect(new Set(paths).size).toBe(paths.length);
    for (const path of paths) expect(path.startsWith("/")).toBe(true);
  });

  it("cada página tiene descripción propia no vacía", () => {
    for (const entry of Object.values(PAGE_SEO)) {
      expect(entry.description.length).toBeGreaterThan(20);
    }
  });

  it("pageMetadata deriva canonical, OpenGraph y Twitter del path", () => {
    const meta = pageMetadata(PAGE_SEO.feed);
    expect(meta.title).toBe(PAGE_SEO.feed.title);
    expect(meta.alternates?.canonical).toBe("/feed");
    expect(meta.openGraph).toMatchObject({ url: "/feed", siteName: "DevPulse" });
    expect(meta.twitter).toMatchObject({ card: "summary_large_image" });
  });

  it("detailMetadata usa canonical por id", () => {
    const meta = detailMetadata({ path: "/feed/abc123", title: "X — cambio detectado" });
    expect(meta.alternates?.canonical).toBe("/feed/abc123");
    expect(meta.description).toBeTruthy();
  });

  it("sitemap cubre todas las rutas indexables con URLs absolutas", () => {
    const entries = sitemap();
    expect(entries).toHaveLength(INDEXABLE_PATHS.length);
    const urls = entries.map((entry) => entry.url);
    for (const url of urls) expect(url.startsWith(SITE_URL)).toBe(true);
    expect(urls).toContain(SITE_URL);
    expect(urls).toContain(`${SITE_URL}/feed`);
    for (const entry of entries) expect(entry.lastModified).toBeInstanceOf(Date);
  });

  it("robots desautoriza /api y enlaza el sitemap", () => {
    const value = robots();
    const rules = Array.isArray(value.rules) ? value.rules : [value.rules];
    const disallow = rules.flatMap((rule) => toArray(rule.disallow));
    const allow = rules.flatMap((rule) => toArray(rule.allow));
    expect(disallow).toContain("/api/");
    expect(allow).toContain("/");
    expect(value.sitemap).toBe(`${SITE_URL}/sitemap.xml`);
  });
});
