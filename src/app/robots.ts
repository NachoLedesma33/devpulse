import type { MetadataRoute } from "next";

import { SITE_URL } from "@/seo";

/**
 * `robots.txt` (F10-05).
 *
 * Permite todo el sitio público y desautoriza `/api/` (los endpoints —incluidos
 * los admin— no deben indexarse). Enlaza el sitemap generado.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/api/"],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
