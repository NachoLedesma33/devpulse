import { PAGE_SEO, pageMetadata } from "@/seo";
import Link from "next/link";
import { Suspense } from "react";

import { FavoriteModelButton } from "@/components/models/favorite-model-button";
import { FavoriteModelsSection } from "@/components/models/favorite-models-section";
import { ModelFilters, type ModelFilterValues } from "@/components/models/model-filters";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { getDb } from "@/lib/db/client";
import { listModelProviders, searchModels, type ModelWithEntity } from "@/lib/db/repositories";
import { formatModelContext, formatModelPrice } from "@/lib/models/format";
import { retirementStatusFromCapabilities } from "@/lib/models/retirement";
import { formatDateTime, formatRelativeTime } from "@/lib/utils";

export const metadata = pageMetadata(PAGE_SEO.models);

type SearchParams = Record<string, string | string[] | undefined>;

const FREE_STATES = ["free", "paid", "unknown"] as const;
type FreeState = (typeof FREE_STATES)[number];

function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function parseFreeState(value: string | undefined): FreeState | undefined {
  return value && (FREE_STATES as readonly string[]).includes(value)
    ? (value as FreeState)
    : undefined;
}

function parseContext(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}

async function ModelsBody({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const provider = one(sp.provider);
  const freeState = parseFreeState(one(sp.free));
  const minContext = parseContext(one(sp.context));

  const current: ModelFilterValues = {};
  if (provider) current.provider = provider;
  if (freeState) current.freeState = freeState;
  if (one(sp.context)) current.minContext = one(sp.context);

  let providers: string[] = [];
  let rows: ModelWithEntity[] = [];
  let unavailable = false;
  try {
    const db = getDb();
    const [providerRows, modelRows] = await Promise.all([
      listModelProviders(db),
      searchModels(db, { provider, freeState, minContext, limit: 200 }),
    ]);
    providers = providerRows;
    rows = modelRows;
  } catch {
    unavailable = true;
  }

  return (
    <>
      <ModelFilters current={current} providers={providers} resultCount={rows.length} />
      <FavoriteModelsSection
        models={rows.map(({ model }) => ({ id: model.id, name: model.name }))}
      />
      <div className="mt-6">
        {unavailable ? (
          <ErrorState
            description="No se pudo leer la base de datos. Verificá TURSO_DATABASE_URL en .env.local y que las migraciones estén aplicadas (npm run db:migrate)."
            title="Base de datos no disponible"
          />
        ) : rows.length === 0 ? (
          <EmptyState
            description="Todavía no hay modelos proyectados con estos filtros. Corré npm run collect para recolectar el catálogo y probá limpiar los filtros."
            title="Sin modelos para mostrar"
          />
        ) : (
          <ul className="flex flex-col gap-3">
            {rows.map(({ model, entity }) => {
              const retirement = retirementStatusFromCapabilities(model.capabilities);
              return (
                <li className="border-border bg-card rounded-xl border p-4" key={model.id}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{model.name}</span>
                    <span className="border-border text-muted-foreground rounded-full border px-2 py-0.5 text-xs">
                      {model.provider}
                    </span>
                    {model.freeState === "free" ? (
                      <span className="border-primary/40 bg-primary/10 rounded-full border px-2 py-0.5 text-xs font-medium">
                        Gratis
                      </span>
                    ) : model.freeState === "unknown" ? (
                      <span className="border-border bg-muted text-muted-foreground rounded-full border px-2 py-0.5 text-xs">
                        Precio sin dato
                      </span>
                    ) : null}
                    {retirement === "retired" ? (
                      <span className="border-border bg-muted text-muted-foreground rounded-full border px-2 py-0.5 text-xs font-medium">
                        Retirado
                      </span>
                    ) : retirement === "possible" ? (
                      <span className="border-border bg-muted text-muted-foreground rounded-full border px-2 py-0.5 text-xs">
                        Posible retiro
                      </span>
                    ) : null}
                    <span className="ml-auto">
                      <FavoriteModelButton modelId={model.id} modelName={model.name} />
                    </span>
                  </div>
                  <dl className="text-muted-foreground mt-3 grid gap-2 text-xs sm:grid-cols-3">
                    <div>
                      <dt className="font-medium">Entrada / salida (1M)</dt>
                      <dd className="text-foreground">
                        {formatModelPrice(model.inputPrice)} / {formatModelPrice(model.outputPrice)}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-medium">Contexto</dt>
                      <dd className="text-foreground">{formatModelContext(model.contextWindow)}</dd>
                    </div>
                    <div>
                      <dt className="font-medium">Detectado</dt>
                      <dd className="text-foreground">
                        <time
                          dateTime={new Date(model.firstSeenAt).toISOString()}
                          title={formatDateTime(model.firstSeenAt)}
                        >
                          {formatRelativeTime(model.firstSeenAt)}
                        </time>
                      </dd>
                    </div>
                  </dl>
                  <div className="mt-3 flex flex-wrap gap-4">
                    <Link
                      className="text-primary focus-visible:ring-ring rounded text-xs underline underline-offset-4 focus-visible:ring-2 focus-visible:outline-none"
                      href={`/models/${model.id}`}
                    >
                      Ver historial
                    </Link>
                    {entity.canonicalUrl ? (
                      <a
                        className="text-primary focus-visible:ring-ring rounded text-xs underline underline-offset-4 focus-visible:ring-2 focus-visible:outline-none"
                        href={entity.canonicalUrl}
                        rel="noreferrer noopener"
                        target="_blank"
                      >
                        Ver ficha en la fuente
                      </a>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </>
  );
}

function ModelsFallback() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true">
      <Skeleton className="h-8 w-full max-w-md" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}

export default function ModelsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <section className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6">
      <header className="mb-6 flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Modelos</h1>
          <Link
            className="text-primary focus-visible:ring-ring rounded text-sm underline underline-offset-4 focus-visible:ring-2 focus-visible:outline-none"
            href="/models/compare"
          >
            Comparar modelos
          </Link>
        </div>
        <p className="text-muted-foreground max-w-prose text-sm leading-relaxed">
          Catálogo de modelos con precio por millón de tokens, contexto y link a la fuente. Los
          datos que la fuente no publica se muestran como «sin dato», nunca como cero.
        </p>
      </header>
      <Suspense fallback={<ModelsFallback />}>
        <ModelsBody searchParams={searchParams} />
      </Suspense>
    </section>
  );
}
