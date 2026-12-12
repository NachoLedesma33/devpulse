import type { Metadata } from "next";

/**
 * Fuente única de metadata y SEO (F10-05).
 *
 * - `PAGE_SEO` alimenta tanto la metadata de cada página como el `sitemap`.
 * - `pageMetadata`/`detailMetadata` derivan canonical, OpenGraph y Twitter del
 *   `path`, para que todas las páginas compartan el mismo formato.
 * - Vive fuera de `src/lib` a propósito: el core no puede importar `next`.
 */

/**
 * URL pública canónica (sin barra final). Configurable por entorno.
 * En Vercel sin `NEXT_PUBLIC_SITE_URL` se usa el dominio de producción del
 * proyecto, nunca el placeholder: canonicals, RSS y sitemap deben apuntar
 * al dominio real.
 */
const VERCEL_PRODUCTION_URL = process.env.VERCEL_PROJECT_PRODUCTION_URL
  ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.replace(/^https?:\/\//, "")}`
  : undefined;

export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ??
  VERCEL_PRODUCTION_URL ??
  "https://devpulse.app"
).replace(/\/+$/, "");

export const SITE_NAME = "DevPulse";
export const SITE_DESCRIPTION =
  "Inteligencia y detección de cambios sobre el ecosistema de herramientas de desarrollo con IA.";
export const SITE_LOCALE = "es_AR";

export interface PageSeo {
  path: string;
  title: string;
  description: string;
}

/** Rutas públicas indexables y su metadata. */
export const PAGE_SEO = {
  home: {
    path: "/",
    title: "DevPulse — Radar del ecosistema de IA para desarrollo",
    description: SITE_DESCRIPTION,
  },
  feed: {
    path: "/feed",
    title: "Feed de cambios",
    description:
      "Últimos cambios detectados en herramientas, modelos y releases de IA para desarrollo.",
  },
  models: {
    path: "/models",
    title: "Catálogo de modelos de IA",
    description:
      "Precios, ventana de contexto y capacidades de modelos de IA, con historial de cambios.",
  },
  compare: {
    path: "/models/compare",
    title: "Comparar modelos de IA",
    description:
      "Compara dos modelos de IA lado a lado: precio, contexto, modalidad y capacidades.",
  },
  releases: {
    path: "/releases",
    title: "Releases de herramientas",
    description: "Últimas versiones de herramientas de desarrollo con IA, con notas de cambios.",
  },
  analytics: {
    path: "/analytics",
    title: "Analítica de cambios",
    description: "Tendencia de cambios por severidad y tipo en el ecosistema de IA.",
  },
  promotions: {
    path: "/promotions",
    title: "Promociones y planes",
    description: "Descuentos, planes gratuitos y cambios de precio en herramientas de IA.",
  },
  sources: {
    path: "/sources",
    title: "Fuentes monitoreadas",
    description:
      "Transparencia total: qué fuentes monitorea DevPulse, cada cuánto y con qué resultado en la última corrida.",
  },
  history: {
    path: "/history",
    title: "Historial de cambios",
    description:
      "Archivo completo de cambios por herramienta o modelo: línea de tiempo de precios, versiones y capacidades.",
  },
} as const satisfies Record<string, PageSeo>;

/** Metadata con canonical, OpenGraph y Twitter derivados de `path`. */
export function pageMetadata(entry: PageSeo): Metadata {
  const { path, title, description } = entry;
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      locale: SITE_LOCALE,
      url: path,
      title,
      description,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
  };
}

/** Metadata de una página de detalle (canonical por id). */
export function detailMetadata(input: {
  path: string;
  title: string;
  description?: string;
}): Metadata {
  return pageMetadata({
    path: input.path,
    title: input.title,
    description: input.description ?? SITE_DESCRIPTION,
  });
}

/** Rutas estáticas indexables, para el `sitemap`. */
export const INDEXABLE_PATHS: readonly string[] = Object.values(PAGE_SEO).map(
  (entry) => entry.path,
);
