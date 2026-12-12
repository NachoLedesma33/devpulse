import { PAGE_SEO, pageMetadata } from "@/seo";
import Link from "next/link";
import { Suspense } from "react";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { getDb } from "@/lib/db/client";
import {
  listEntityTypes,
  listPlatforms,
  searchEntities,
  type EntityWithPlatform,
} from "@/lib/db/repositories";
import { formatDateTime, formatRelativeTime } from "@/lib/utils";

export const metadata = pageMetadata(PAGE_SEO.history);

type SearchParams = Record<string, string | string[] | undefined>;

function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

const inputClass =
  "border-input bg-background focus-visible:ring-ring h-8 rounded-md border px-2 text-sm focus-visible:ring-2 focus-visible:outline-none";

function HistoryFallback() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true">
      <Skeleton className="h-8 w-full max-w-md" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}

async function HistoryBody({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const query = one(sp.q)?.trim() || undefined;
  const platformId = one(sp.platform) || undefined;
  const entityType = one(sp.type) || undefined;
  const hasFilters = Boolean(query || platformId || entityType);

  let platforms: { id: string; name: string }[] = [];
  let types: string[] = [];
  let rows: EntityWithPlatform[] = [];
  let unavailable = false;
  try {
    const db = getDb();
    const [platformRows, typeRows, entityRows] = await Promise.all([
      listPlatforms(db),
      listEntityTypes(db),
      searchEntities(db, { platformId, entityType, query, limit: 50 }),
    ]);
    platforms = platformRows.map((platform) => ({ id: platform.id, name: platform.name }));
    types = typeRows;
    rows = entityRows;
  } catch {
    unavailable = true;
  }

  return (
    <>
      <form action="/history" className="flex flex-col gap-3" method="get" role="search">
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-muted-foreground font-medium">Buscar</span>
            <input
              className={inputClass}
              defaultValue={query ?? ""}
              name="q"
              placeholder="Nombre o clave externa"
              type="search"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-muted-foreground font-medium">Plataforma</span>
            <select className={inputClass} defaultValue={platformId ?? ""} name="platform">
              <option value="">Todas</option>
              {platforms.map((platform) => (
                <option key={platform.id} value={platform.id}>
                  {platform.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-muted-foreground font-medium">Tipo</span>
            <select className={inputClass} defaultValue={entityType ?? ""} name="type">
              <option value="">Todos</option>
              {types.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </label>
          <Button type="submit" variant="outline">
            Buscar
          </Button>
          {hasFilters ? (
            <Button asChild variant="outline">
              <Link href="/history">Limpiar</Link>
            </Button>
          ) : null}
        </div>
        <p aria-live="polite" className="text-muted-foreground text-xs">
          {rows.length === 1 ? "1 entidad" : `${rows.length} entidades`}
          {rows.length >= 50 ? " (mostrando las primeras 50 por última vez vista)" : ""}
        </p>
      </form>

      <div className="mt-6">
        {unavailable ? (
          <ErrorState
            description="No se pudo leer la base de datos. Verificá TURSO_DATABASE_URL en .env.local y que las migraciones estén aplicadas (npm run db:migrate)."
            title="Base de datos no disponible"
          />
        ) : rows.length === 0 ? (
          hasFilters ? (
            <EmptyState
              description="Ninguna entidad coincide con la búsqueda. Probá con otra clave o limpiá los filtros."
              title="Sin entidades con esos filtros"
            />
          ) : (
            <EmptyState
              description="Todavía no hay entidades registradas. La recolección corre cada 30 minutos y crea una entidad por cada herramienta o modelo detectado."
              title="Todavía no hay entidades"
            />
          )
        ) : (
          <ul className="flex flex-col gap-3">
            {rows.map(({ entity, platform }) => (
              <li key={entity.id}>
                <Link
                  className="border-border bg-card hover:bg-muted/50 focus-visible:ring-ring block rounded-xl border p-4 transition-colors motion-reduce:transition-none focus-visible:ring-2 focus-visible:outline-none"
                  href={`/history/${entity.id}`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium break-all">{entity.externalKey}</span>
                    <span className="border-border text-muted-foreground rounded-full border px-2 py-0.5 text-xs">
                      {platform.name}
                    </span>
                    <span className="border-border bg-muted text-muted-foreground rounded-full border px-2 py-0.5 font-mono text-xs">
                      {entity.entityType}
                    </span>
                  </div>
                  <p className="text-muted-foreground mt-2 text-xs">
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
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

export default function HistoryPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <section className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6">
      <header className="mb-6 flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Historial</h1>
        <p className="text-muted-foreground max-w-prose text-sm leading-relaxed">
          El archivo completo: buscá una herramienta o modelo y mirá su línea de tiempo de cambios
          desde la primera detección. El feed muestra lo reciente; el historial muestra el recorrido
          entero.
        </p>
      </header>
      <Suspense fallback={<HistoryFallback />}>
        <HistoryBody searchParams={searchParams} />
      </Suspense>
    </section>
  );
}
