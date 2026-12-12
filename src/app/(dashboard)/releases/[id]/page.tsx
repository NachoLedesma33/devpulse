import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { getDb } from "@/lib/db/client";
import {
  getPreviousRelease,
  getReleaseWithEntity,
  type ReleaseWithEntity,
} from "@/lib/db/repositories";
import { buildReleaseDiff, summaryFromHighlights } from "@/lib/releases/diff";
import { formatDateTime, formatRelativeTime } from "@/lib/utils";
import { detailMetadata } from "@/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  let title = "Detalle del release";
  try {
    const found = await getReleaseWithEntity(getDb(), id);
    if (found) title = `${found.entity.externalKey} ${found.release.version} — release`;
  } catch {
    // Sin base de datos disponible: se mantiene el título genérico.
  }
  return detailMetadata({ path: `/releases/${id}`, title });
}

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

async function ReleaseBody({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;

  let detail: ReleaseWithEntity | undefined;
  let previous: ReleaseWithEntity | undefined;
  let unavailable = false;
  try {
    const db = getDb();
    detail = await getReleaseWithEntity(db, id);
    if (detail) {
      previous = await getPreviousRelease(db, {
        platformId: detail.entity.platformId,
        publishedAt: detail.release.publishedAt,
        excludeId: detail.release.id,
      });
    }
  } catch {
    unavailable = true;
  }

  if (unavailable) {
    return (
      <EmptyState
        description="No se pudo leer la base de datos. Verificá TURSO_DATABASE_URL y que las migraciones estén aplicadas."
        title="Base de datos no disponible"
      />
    );
  }
  if (!detail) notFound();

  const diff = buildReleaseDiff(
    { version: detail.release.version, notes: summaryFromHighlights(detail.release.highlights) },
    previous
      ? {
          version: previous.release.version,
          notes: summaryFromHighlights(previous.release.highlights),
        }
      : null,
  );
  const { release } = detail;
  const notes = summaryFromHighlights(release.highlights);

  return (
    <article className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <Link
        className="text-muted-foreground hover:text-foreground focus-visible:ring-ring rounded text-sm focus-visible:ring-2 focus-visible:outline-none"
        href="/releases"
      >
        ← Volver a releases
      </Link>

      <header className="mt-4 flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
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
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{release.version}</h1>
        {release.notesUrl ? (
          <a
            className="text-primary focus-visible:ring-ring w-fit rounded text-sm underline underline-offset-4 focus-visible:ring-2 focus-visible:outline-none"
            href={release.notesUrl}
            rel="noreferrer noopener"
            target="_blank"
          >
            Ver notas en la fuente
          </a>
        ) : (
          <p className="text-muted-foreground text-sm">La fuente no publicó un link a las notas.</p>
        )}
      </header>

      <section aria-labelledby="cambios" className="mt-8 flex flex-col gap-3">
        <h2 className="font-heading text-lg font-medium" id="cambios">
          Cambios respecto de la versión anterior
        </h2>
        {diff.note ? (
          <p className="text-muted-foreground text-sm">{diff.note}</p>
        ) : (
          <div className="flex flex-col gap-2">
            <p className="text-muted-foreground text-sm">
              Comparado con {diff.previousVersion}: {diff.added.length} líneas nuevas y{" "}
              {diff.removed.length} quitadas.
            </p>
            {diff.added.length > 0 ? (
              <div>
                <h3 className="text-sm font-medium">Agregado</h3>
                <ul className="text-muted-foreground mt-1 list-disc pl-5 text-sm">
                  {diff.added.map((line) => (
                    <li key={`add-${line}`}>{line}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {diff.removed.length > 0 ? (
              <div>
                <h3 className="text-sm font-medium">Quitado</h3>
                <ul className="text-muted-foreground mt-1 list-disc pl-5 text-sm">
                  {diff.removed.map((line) => (
                    <li key={`del-${line}`}>{line}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        )}
      </section>

      <section aria-labelledby="notas" className="mt-8 flex flex-col gap-3">
        <h2 className="font-heading text-lg font-medium" id="notas">
          Notas de esta versión
        </h2>
        {notes ? (
          <p className="text-muted-foreground whitespace-pre-line text-sm">{notes}</p>
        ) : (
          <p className="text-muted-foreground text-sm">
            La fuente no publicó notas para esta versión.
          </p>
        )}
      </section>
    </article>
  );
}

export default function ReleaseDetailPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<Skeleton className="mx-4 mt-8 h-40 w-full max-w-3xl" />}>
      <ReleaseBody params={params} />
    </Suspense>
  );
}
