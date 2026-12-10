import type { MetadataRoute } from "next";

import { PAGE_SEO, SITE_URL } from "@/seo";

/**
 * `sitemap.xml` (F10-05): una entrada por ruta pública estática de `PAGE_SEO`.
 * Las páginas de detalle se descubren por enlaces; no se enumeran acá.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();
  return Object.values(PAGE_SEO).map((entry) => ({
    url: entry.path === "/" ? SITE_URL : `${SITE_URL}${entry.path}`,
    lastModified,
    changeFrequency: "daily",
    priority: entry.path === "/" ? 1 : 0.7,
  }));
}
