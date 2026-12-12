import { PAGE_SEO, pageMetadata } from "@/seo";
import { connection } from "next/server";
import { Suspense } from "react";

import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { getDb } from "@/lib/db/client";
import {
  getLatestSourceRun,
  listSourcesWithPlatform,
  type SourceWithPlatform,
} from "@/lib/db/repositories";
import type { Run } from "@/lib/db/schema";
import { reconcileSources, type SourceStaleness } from "@/lib/reconciliation/stale";
import { formatDateTime, formatRelativeTime } from "@/lib/utils";

export const metadata = pageMetadata(PAGE_SEO.sources);

function humanSourceUrl(url: string): string {
  const github = url.match(/^https:\/\/api\.github\.com\/repos\/([^/]+)\/([^/]+)\/releases\/?$/);
  if (github) return `https://github.com/${github[1]}/${github[2]}/releases`;
  if (url === "https://openrouter.ai/api/v1/models") return "https://openrouter.ai/models";
  if (url === "https://opencode.ai/changelog.xml") return "https://opencode.ai/changelog";
  return url;
}

function SourceRow({
  row,
  latestRun,
  stale,
}: {
  row: SourceWithPlatform;
  latestRun: Run | undefined;
  stale: boolean;
}) {
  const { source, platform } = row;

  return (
    <li className="border-border bg-card rounded-xl border p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{source.id}</span>
        <span className="border-border text-muted-foreground rounded-full border px-2 py-0.5 text-xs">
          {platform.name}
        </span>
        <span className="border-border text-muted-foreground rounded-full border px-2 py-0.5 font-mono text-xs">
          {source.kind}
        </span>
        <span className="border-border bg-muted text-muted-foreground rounded-full border px-2 py-0.5 text-xs font-medium">
          {source.enabled ? "activa" : "desactivada"}
        </span>
      </div>
      <dl className="text-muted-foreground mt-3 grid gap-2 text-xs sm:grid-cols-3">
        <div>
          <dt className="font-medium">Intervalo</dt>
          <dd className="text-foreground">cada {source.intervalMinutes} min</dd>
        </div>
        <div>
          <dt className="font-medium">Última corrida</dt>
          <dd className="text-foreground">
            {latestRun ? (
              <>
                {latestRun.status} ·{" "}
                <time
                  dateTime={new Date(latestRun.startedAt).toISOString()}
                  title={formatDateTime(latestRun.startedAt)}
                >
                  {formatRelativeTime(latestRun.startedAt)}
                </time>
              </>
            ) : (
              "sin corridas registradas"
            )}
          </dd>
        </div>
        <div>
          <dt className="font-medium">Último éxito</dt>
          <dd className="text-foreground">
            {source.lastSuccessAt ? (
              <time
                dateTime={new Date(source.lastSuccessAt).toISOString()}
                title={formatDateTime(source.lastSuccessAt)}
              >
                {formatRelativeTime(source.lastSuccessAt)}
              </time>
            ) : (
              "sin registro"
            )}
            {stale ? <span className="text-destructive font-medium"> · vencido</span> : null}
          </dd>
        </div>
      </dl>
      {latestRun?.status === "success" ? (
        <p className="text-muted-foreground mt-3 text-xs">
          {latestRun.itemsFetched} ítems · {latestRun.changesDetected} cambios
        </p>
      ) : null}
      {latestRun?.status === "error" ? (
        <p className="text-destructive mt-3 text-xs">
          Error en la última corrida: {latestRun.errorCode ?? "sin código"}
          {latestRun.errorMessage ? ` — ${latestRun.errorMessage}` : ""}
        </p>
      ) : null}
      <div className="mt-3">
        <a
          className="text-primary focus-visible:ring-ring rounded text-xs underline underline-offset-4 focus-visible:ring-2 focus-visible:outline-none"
          href={humanSourceUrl(source.url)}
          rel="noreferrer noopener"
          target="_blank"
        >
          Abrir URL de la fuente
        </a>
      </div>
    </li>
  );
}

async function SourcesBody() {
  await connection();

  let rows: SourceWithPlatform[] = [];
  let latestRuns: (Run | undefined)[] = [];
  let staleSources: SourceStaleness[] = [];
  let unavailable = false;
  try {
    const db = getDb();
    rows = await listSourcesWithPlatform(db);
    latestRuns = await Promise.all(rows.map((row) => getLatestSourceRun(db, row.source.id)));
    // Reconciliación (F8-06): se calcula al leer; si el cron de recolección se
    // detuvo, el aviso aparece igual sin que ningún job haya corrido.
    staleSources = (await reconcileSources(db)).stale;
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
        description="No hay fuentes registradas. Las fuentes se cargan con la semilla de la base (npm run db:seed); sin fuentes no hay recolección."
        title="Sin fuentes registradas"
      />
    );
  }

  const enabled = rows.filter((row) => row.source.enabled).length;
  const staleIds = new Set(staleSources.map((evaluation) => evaluation.sourceId));

  return (
    <div className="flex flex-col gap-4">
      <p aria-live="polite" className="text-muted-foreground text-xs">
        {rows.length === 1 ? "1 fuente" : `${rows.length} fuentes`} · {enabled} activas
      </p>
      {staleSources.length > 0 ? (
        <p
          className="border-destructive/40 bg-destructive/10 rounded-xl border px-4 py-3 text-sm"
          role="alert"
        >
          <strong>Reconciliación:</strong> {staleSources.length}{" "}
          {staleSources.length === 1 ? "fuente sin éxito reciente" : "fuentes sin éxito reciente"} —{" "}
          {staleSources
            .map(
              (evaluation) =>
                `${evaluation.sourceId} (${
                  evaluation.lastSuccessAt
                    ? formatRelativeTime(evaluation.lastSuccessAt)
                    : "sin registro"
                })`,
            )
            .join(", ")}
          . La recolección puede estar detenida; este aviso se calcula al leer, sin depender del
          cron.
        </p>
      ) : null}
      <ul className="flex flex-col gap-3">
        {rows.map((row, i) => (
          <SourceRow
            key={row.source.id}
            row={row}
            latestRun={latestRuns[i]}
            stale={staleIds.has(row.source.id)}
          />
        ))}
      </ul>
    </div>
  );
}

function SourcesFallback() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true">
      <Skeleton className="h-5 w-48" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}

export default function SourcesPage() {
  return (
    <section className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6">
      <header className="mb-6 flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Fuentes</h1>
        <p className="text-muted-foreground max-w-prose text-sm leading-relaxed">
          DevPulse no inventa datos: cada cambio viene de una fuente pública (releases de GitHub,
          feeds RSS, catálogos de precios). Acá se ve en vivo qué se monitorea, cada cuánto y cómo
          fue la última corrida de cada fuente.
        </p>
      </header>
      <Suspense fallback={<SourcesFallback />}>
        <SourcesBody />
      </Suspense>
    </section>
  );
}
