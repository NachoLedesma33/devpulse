import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SeverityBadge } from "@/components/changes/severity-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { CHANGE_TYPE_LABELS } from "@/lib/changes/labels";
import { getDb } from "@/lib/db/client";
import {
  getEntity,
  listEntitySnapshots,
  listPlatforms,
  searchChanges,
  type ChangeWithEntity,
} from "@/lib/db/repositories";
import type { ChangeType, Entity, Severity } from "@/lib/db/schema";
import { formatDateTime, formatRelativeTime } from "@/lib/utils";
import { detailMetadata } from "@/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  let title = "Historial";
  try {
    const entity = await getEntity(getDb(), id);
    if (entity) title = `${entity.externalKey} — historial`;
  } catch {
    // Sin base de datos disponible: se mantiene el título genérico.
  }
  return detailMetadata({
    path: `/history/${id}`,
    title,
    description: "Línea de tiempo de cambios detectados para esta herramienta o modelo.",
  });
}

type SnapshotSummary = Awaited<ReturnType<typeof listEntitySnapshots>>;

async function HistoryDetailBody({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  let entity: Entity | undefined;
  let platformName: string | undefined;
  let rows: ChangeWithEntity[] = [];
  let snapshots: SnapshotSummary = [];
  let unavailable = false;
  let missing = false;
  try {
    const db = getDb();
    entity = await getEntity(db, id);
    if (!entity) {
      missing = true;
    } else {
      const [changeRows, snapshotRows, platformRows] = await Promise.all([
        searchChanges(db, { entityId: id, limit: 100 }),
        listEntitySnapshots(db, id),
        listPlatforms(db),
      ]);
      rows = changeRows;
      snapshots = snapshotRows;
      platformName = platformRows.find((platform) => platform.id === entity?.platformId)?.name;
    }
  } catch {
    unavailable = true;
  }

  if (unavailable) {
    return (
      <article className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
        <ErrorState
          description="No se pudo leer la base de datos. Verificá TURSO_DATABASE_URL en .env.local y que las migraciones estén aplicadas (npm run db:migrate)."
          title="Base de datos no disponible"
        />
      </article>
    );
  }

  if (missing) notFound();

  if (!entity) notFound();

  const recentSnapshots = [...snapshots].reverse().slice(0, 10);

  return (
    <article className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <Link
        className="text-muted-foreground hover:text-foreground focus-visible:ring-ring rounded text-sm focus-visible:ring-2 focus-visible:outline-none"
        href="/history"
      >
        ← Volver al historial
      </Link>

      <header className="mt-4 flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="border-border text-muted-foreground rounded-full border px-2 py-0.5 text-xs">
            {platformName ?? entity.platformId}
          </span>
          <span className="border-border bg-muted text-muted-foreground rounded-full border px-2 py-0.5 font-mono text-xs">
            {entity.entityType}
          </span>
        </div>
        <h1 className="text-2xl font-semibold tracking-tight break-all sm:text-3xl">
          {entity.externalKey}
        </h1>
        <p className="text-muted-foreground text-sm">
          Registrada{" "}
          <time
            dateTime={new Date(entity.firstSeenAt).toISOString()}
            title={formatDateTime(entity.firstSeenAt)}
          >
            {formatRelativeTime(entity.firstSeenAt)}
          </time>{" "}
          · Última vez vista{" "}
          <time
            dateTime={new Date(entity.lastSeenAt).toISOString()}
            title={formatDateTime(entity.lastSeenAt)}
          >
            {formatRelativeTime(entity.lastSeenAt)}
          </time>
        </p>
        {entity.canonicalUrl ? (
          <p className="text-sm">
            <a
              className="text-primary focus-visible:ring-ring rounded underline underline-offset-4 focus-visible:ring-2 focus-visible:outline-none"
              href={entity.canonicalUrl}
              rel="noreferrer noopener"
              target="_blank"
            >
              Ver en la fuente
            </a>
          </p>
        ) : null}
      </header>

      <section aria-labelledby="linea-de-tiempo" className="mt-8 flex flex-col gap-3">
        <h2 className="font-heading text-lg font-medium" id="linea-de-tiempo">
          Cambios detectados
        </h2>
        {rows.length === 0 ? (
          <EmptyState
            description="Esta entidad todavía no tiene cambios registrados: solo aparecen cuando una lectura nueva difiere de la anterior. Las lecturas guardadas se listan abajo."
            title="Todavía no hay cambios para esta entidad"
          />
        ) : (
          <ol className="flex flex-col gap-3">
            {rows.map(({ change }) => (
              <li key={change.id}>
                <Link
                  className="border-border bg-card hover:bg-muted/50 focus-visible:ring-ring block rounded-xl border p-4 transition-colors motion-reduce:transition-none focus-visible:ring-2 focus-visible:outline-none"
                  href={`/feed/${change.id}`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <SeverityBadge severity={change.severity as Severity} />
                    <span className="font-medium">
                      {CHANGE_TYPE_LABELS[change.changeType as ChangeType]}
                    </span>
                  </div>
                  {change.summary ? (
                    <p className="mt-2 text-sm leading-relaxed">{change.summary}</p>
                  ) : null}
                  <p className="text-muted-foreground mt-2 text-xs">
                    Detectado{" "}
                    <time
                      dateTime={new Date(change.detectedAt).toISOString()}
                      title={formatDateTime(change.detectedAt)}
                    >
                      {formatRelativeTime(change.detectedAt)}
                    </time>
                  </p>
                </Link>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section aria-labelledby="lecturas" className="mt-8 flex flex-col gap-3">
        <h2 className="font-heading text-lg font-medium" id="lecturas">
          Lecturas registradas
        </h2>
        {snapshots.length === 0 ? (
          <EmptyState
            description="Todavía no hay lecturas guardadas para esta entidad."
            title="Sin lecturas registradas"
          />
        ) : (
          <>
            <p className="text-muted-foreground text-xs">
              {snapshots.length === 1 ? "1 lectura" : `${snapshots.length} lecturas`} · se muestran
              las 10 más recientes
            </p>
            <ul className="border-border divide-border divide-y rounded-xl border text-sm">
              {recentSnapshots.map((snapshot) => (
                <li
                  className="flex flex-wrap items-center justify-between gap-2 p-3"
                  key={`${snapshot.capturedAt.getTime()}`}
                >
                  <span>{formatDateTime(snapshot.capturedAt)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </article>
  );
}

function DetailFallback() {
  return (
    <div
      className="mx-auto flex w-full max-w-3xl flex-col gap-3 px-4 py-8 sm:px-6"
      aria-busy="true"
    >
      <Skeleton className="h-6 w-40" />
      <Skeleton className="h-10 w-2/3" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}

export default function HistoryDetailPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<DetailFallback />}>
      <HistoryDetailBody params={params} />
    </Suspense>
  );
}
