import { PAGE_SEO, pageMetadata } from "@/seo";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { getDb } from "@/lib/db/client";
import { listReleasesWithPlatform, type ReleaseWithPlatform } from "@/lib/db/repositories";
import { summaryFromHighlights } from "@/lib/releases/diff";
import { formatDateTime, formatRelativeTime } from "@/lib/utils";

export const metadata = pageMetadata(PAGE_SEO.releases);

const CHANNEL_LABEL: Record<string, string> = {
  desktop: "Desktop",
  cli: "CLI",
  tui: "TUI",
  sdk: "SDK",
  api: "API",
};

function channelLabel(channel: string): string {
  return CHANNEL_LABEL[channel] ?? channel;
}

function groupByPlatform(
  rows: ReleaseWithPlatform[],
): { platformName: string; releases: ReleaseWithPlatform[] }[] {
  const groups = new Map<string, ReleaseWithPlatform[]>();
  for (const row of rows) {
    const list = groups.get(row.platformName);
    if (list) list.push(row);
    else groups.set(row.platformName, [row]);
  }
  return [...groups.entries()].map(([platformName, releases]) => ({ platformName, releases }));
}

async function ReleaseSearch({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const rawQuery = Array.isArray(sp.q) ? sp.q[0] : sp.q;
  const query = rawQuery ?? "";

  return (
    <form
      aria-label="Buscar releases"
      className="mt-6 flex flex-wrap items-end gap-2"
      method="get"
      role="search"
    >
      <label className="flex flex-col gap-1 text-xs">
        <span className="text-muted-foreground font-medium">Versión o texto de notas</span>
        <input
          className="border-border bg-background focus-visible:ring-ring w-64 rounded-md border px-3 py-1.5 text-sm focus-visible:ring-2 focus-visible:outline-none"
          defaultValue={query}
          name="q"
          placeholder="p. ej. 2.5.0 o sesión"
          type="search"
        />
      </label>
      <button
        className="border-border bg-card hover:bg-muted focus-visible:ring-ring rounded-md border px-3 py-1.5 text-sm focus-visible:ring-2 focus-visible:outline-none"
        type="submit"
      >
        Buscar
      </button>
      {query ? (
        <Link
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring rounded px-2 py-1.5 text-sm focus-visible:ring-2 focus-visible:outline-none"
          href="/releases"
        >
          Limpiar
        </Link>
      ) : null}
    </form>
  );
}

async function ReleasesBody({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const sp = await searchParams;
  const rawQuery = Array.isArray(sp.q) ? sp.q[0] : sp.q;
  const query = rawQuery?.trim() ?? "";

  let rows: ReleaseWithPlatform[] = [];
  let unavailable = false;
  try {
    rows = await listReleasesWithPlatform(getDb(), query ? { query } : {});
  } catch {
    unavailable = true;
  }

  if (unavailable) {
    return (
      <ErrorState
        description="No se pudo leer la base de datos. Verificá TURSO_DATABASE_URL en .env.local y que las migraciones estén aplicadas (npm run db:migrate)."
        title="Base de datos no disponible"
      />
    );
  }

  if (rows.length === 0) {
    return (
      <EmptyState
        description={
          query
            ? "Ningún release coincide con la búsqueda. Probá con otra versión o palabra de las notas, o limpiá el campo."
            : "Todavía no hay releases proyectados. Corré npm run collect para recolectar las fuentes de GitHub y volvé a abrir esta vista."
        }
        title={query ? "Sin coincidencias" : "Sin releases para mostrar"}
      />
    );
  }

  const groups = groupByPlatform(rows);

  return (
    <div className="flex flex-col gap-8">
      {groups.map((group) => (
        <section aria-labelledby={`plataforma-${group.platformName}`} key={group.platformName}>
          <h2 className="font-heading text-lg font-medium" id={`plataforma-${group.platformName}`}>
            {group.platformName}
          </h2>
          <p className="text-muted-foreground text-sm">
            {group.releases.length} {group.releases.length === 1 ? "release" : "releases"} · más
            recientes primero
          </p>
          <ul className="mt-3 flex flex-col gap-3">
            {group.releases.map(({ release }) => {
              const summary = summaryFromHighlights(release.highlights);
              return (
                <li className="border-border bg-card rounded-xl border p-4" key={release.id}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{release.version}</span>
                    <span className="border-border text-muted-foreground rounded-full border px-2 py-0.5 text-xs">
                      {channelLabel(release.channel)}
                    </span>
                    {release.publishedAt ? (
                      <time
                        className="text-muted-foreground text-xs"
                        dateTime={new Date(release.publishedAt).toISOString()}
                        title={formatDateTime(release.publishedAt)}
                      >
                        {formatRelativeTime(release.publishedAt)}
                      </time>
                    ) : (
                      <span className="text-muted-foreground text-xs">sin fecha</span>
                    )}
                  </div>
                  {summary ? (
                    <p className="text-muted-foreground mt-2 line-clamp-2 text-sm">{summary}</p>
                  ) : (
                    <p className="text-muted-foreground mt-2 text-sm">Sin notas publicadas.</p>
                  )}
                  {release.notesUrl ? (
                    <a
                      className="text-primary focus-visible:ring-ring mr-4 mt-3 inline-block rounded text-xs underline underline-offset-4 focus-visible:ring-2 focus-visible:outline-none"
                      href={release.notesUrl}
                      rel="noreferrer noopener"
                      target="_blank"
                    >
                      Ver notas de la versión
                    </a>
                  ) : null}
                  <Link
                    className="text-primary focus-visible:ring-ring mt-3 inline-block rounded text-xs underline underline-offset-4 focus-visible:ring-2 focus-visible:outline-none"
                    href={`/releases/${release.id}`}
                  >
                    Ver detalle y cambios
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

export default function ReleasesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <article className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Releases</h1>
        <p className="text-muted-foreground text-sm">
          Versiones publicadas por plataforma, agrupadas y en orden cronológico inverso.
        </p>
      </header>
      <Suspense fallback={<Skeleton className="mt-6 h-14 w-full" />}>
        <ReleaseSearch searchParams={searchParams} />
      </Suspense>
      <div className="mt-6">
        <Suspense fallback={<Skeleton className="h-40 w-full" />}>
          <ReleasesBody searchParams={searchParams} />
        </Suspense>
      </div>
    </article>
  );
}
