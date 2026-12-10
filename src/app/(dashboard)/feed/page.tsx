import { PAGE_SEO, pageMetadata } from "@/seo";
import Link from "next/link";
import { Suspense } from "react";

import { SeverityBadge } from "@/components/changes/severity-badge";
import { FeedFilters, type FeedFilterValues } from "@/components/changes/feed-filters";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { CHANGE_TYPE_LABELS } from "@/lib/changes/labels";
import { getDb } from "@/lib/db/client";
import { listPlatforms, searchChanges, type ChangeWithEntity } from "@/lib/db/repositories";
import { CHANGE_TYPES, SEVERITIES, type ChangeType, type Severity } from "@/lib/db/schema";
import { formatDateTime } from "@/lib/utils";

export const metadata = pageMetadata(PAGE_SEO.feed);

type SearchParams = Record<string, string | string[] | undefined>;

function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function parseType(value: string | undefined): ChangeType | undefined {
  return value && (CHANGE_TYPES as readonly string[]).includes(value)
    ? (value as ChangeType)
    : undefined;
}

function parseSeverity(value: string | undefined): Severity | undefined {
  return value && (SEVERITIES as readonly string[]).includes(value)
    ? (value as Severity)
    : undefined;
}

function parseDate(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const time = Date.parse(value);
  return Number.isNaN(time) ? undefined : time;
}

function FeedFallback() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true">
      <Skeleton className="h-8 w-full max-w-md" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}

async function FeedBody({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const platformId = one(sp.platform);
  const changeType = parseType(one(sp.type));
  const severity = parseSeverity(one(sp.severity));
  const from = parseDate(one(sp.from));
  const toRaw = parseDate(one(sp.to));
  const to = toRaw === undefined ? undefined : toRaw + 86_399_999;

  const current: FeedFilterValues = {};
  if (platformId) current.platformId = platformId;
  if (changeType) current.changeType = changeType;
  if (severity) current.severity = severity;
  if (one(sp.from)) current.from = one(sp.from);
  if (one(sp.to)) current.to = one(sp.to);

  let platforms: { id: string; name: string }[] = [];
  let rows: ChangeWithEntity[] = [];
  let unavailable = false;
  try {
    const db = getDb();
    const [platformRows, changeRows] = await Promise.all([
      listPlatforms(db),
      searchChanges(db, { platformId, changeType, severity, from, to, limit: 50 }),
    ]);
    platforms = platformRows.map((platform) => ({ id: platform.id, name: platform.name }));
    rows = changeRows;
  } catch {
    unavailable = true;
  }

  return (
    <>
      <FeedFilters current={current} platforms={platforms} resultCount={rows.length} />
      <div className="mt-6">
        {unavailable ? (
          <ErrorState
            description="No se pudo leer la base de datos. Verificá TURSO_DATABASE_URL en .env.local y que las migraciones estén aplicadas (npm run db:migrate)."
            title="Base de datos no disponible"
          />
        ) : rows.length === 0 ? (
          <EmptyState
            description="Todavía no hay cambios registrados con estos filtros. La recolección corre cada 30 minutos: probá limpiar los filtros o revisar las fuentes habilitadas."
            title="Todavía no hay cambios"
          />
        ) : (
          <ul className="flex flex-col gap-3">
            {rows.map(({ change, entity }) => (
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
                    <span className="text-muted-foreground text-xs">
                      {entity.platformId} · {entity.entityType} · {entity.externalKey}
                    </span>
                  </div>
                  {change.summary ? (
                    <p className="mt-2 text-sm leading-relaxed">{change.summary}</p>
                  ) : null}
                  <p className="text-muted-foreground mt-2 text-xs">
                    Detectado {formatDateTime(change.detectedAt)}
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

export default function FeedPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <section className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6">
      <header className="mb-6 flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Feed de cambios</h1>
        <p className="text-muted-foreground max-w-prose text-sm leading-relaxed">
          Cambios detectados en el ecosistema, agrupados y con su evidencia. Cada entrada separa el
          hecho de la interpretación.
        </p>
      </header>
      <Suspense fallback={<FeedFallback />}>
        <FeedBody searchParams={searchParams} />
      </Suspense>
    </section>
  );
}
