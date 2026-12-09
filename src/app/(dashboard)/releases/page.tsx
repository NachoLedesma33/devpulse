import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { getDb } from "@/lib/db/client";
import { listReleasesWithPlatform, type ReleaseWithPlatform } from "@/lib/db/repositories";
import { summaryFromHighlights } from "@/lib/releases/diff";
import { formatDateTime } from "@/lib/utils";

export const metadata: Metadata = { title: "Releases" };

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

async function ReleasesBody() {
  await connection();
  let rows: ReleaseWithPlatform[] = [];
  let unavailable = false;
  try {
    rows = await listReleasesWithPlatform(getDb());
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
        description="Todavía no hay releases proyectados. Corré npm run collect para recolectar las fuentes de GitHub y volvé a abrir esta vista."
        title="Sin releases para mostrar"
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
                    <span className="text-muted-foreground text-xs">
                      {release.publishedAt ? formatDateTime(release.publishedAt) : "sin fecha"}
                    </span>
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

export default function ReleasesPage() {
  return (
    <article className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Releases</h1>
        <p className="text-muted-foreground text-sm">
          Versiones publicadas por plataforma, agrupadas y en orden cronológico inverso.
        </p>
      </header>
      <div className="mt-6">
        <Suspense fallback={<Skeleton className="h-40 w-full" />}>
          <ReleasesBody />
        </Suspense>
      </div>
    </article>
  );
}
