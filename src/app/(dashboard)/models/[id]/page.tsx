import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { getDb } from "@/lib/db/client";
import { getModelWithEntity, listEntitySnapshots } from "@/lib/db/repositories";
import { buildModelHistory } from "@/lib/models/history";
import { retirementStatusFromCapabilities } from "@/lib/models/retirement";
import { formatDateTime, formatRelativeTime } from "@/lib/utils";
import { detailMetadata } from "@/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  let title = "Historial del modelo";
  try {
    const found = await getModelWithEntity(getDb(), id);
    if (found) title = `${found.model.provider} ${found.model.name} — historial`;
  } catch {
    // Sin base de datos disponible: se mantiene el título genérico.
  }
  return detailMetadata({ path: `/models/${id}`, title });
}

const MONEY = new Intl.NumberFormat("es-AR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function formatPrice(value: string | null): string {
  if (value === null) return "sin dato";
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return value;
  return parsed === 0 ? "gratis" : `US$ ${MONEY.format(parsed)}`;
}

function formatContext(value: number | null): string {
  return value === null ? "sin dato" : `${new Intl.NumberFormat("es-AR").format(value)} tokens`;
}

function fieldLabel(field: string): string {
  if (field === "inputPrice") return "precio de entrada";
  if (field === "outputPrice") return "precio de salida";
  return "contexto";
}

async function ModelHistoryBody({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  let detail: Awaited<ReturnType<typeof getModelWithEntity>>;
  let snapshots: Awaited<ReturnType<typeof listEntitySnapshots>>;
  try {
    const db = getDb();
    detail = await getModelWithEntity(db, id);
    snapshots = detail ? await listEntitySnapshots(db, detail.entity.id) : [];
  } catch {
    detail = undefined;
    snapshots = [];
  }
  if (!detail) notFound();

  const { model, entity } = detail;
  const retirement = retirementStatusFromCapabilities(model.capabilities);
  const history = buildModelHistory(snapshots);

  return (
    <article className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <Link
        className="text-muted-foreground hover:text-foreground focus-visible:ring-ring rounded text-sm focus-visible:ring-2 focus-visible:outline-none"
        href="/models"
      >
        ← Volver a modelos
      </Link>

      <header className="mt-4 flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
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
        </div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{model.name}</h1>
        <p className="text-muted-foreground text-sm">
          Detectado{" "}
          <time
            dateTime={new Date(model.firstSeenAt).toISOString()}
            title={formatDateTime(model.firstSeenAt)}
          >
            {formatRelativeTime(model.firstSeenAt)}
          </time>{" "}
          · {history.length} {history.length === 1 ? "snapshot" : "snapshots"} registrados
        </p>
        {retirement === "retired" ? (
          <p className="text-muted-foreground text-sm">
            Ausente del catálogo en dos corridas exitosas seguidas: se marca como retirado. El
            historial se conserva como último estado conocido.
          </p>
        ) : retirement === "possible" ? (
          <p className="text-muted-foreground text-sm">
            Ausente en la última corrida: puede ser una baja temporal o un error de recolección. No
            se afirma el retiro hasta la segunda ausencia seguida.
          </p>
        ) : null}
      </header>

      <section aria-labelledby="historial" className="mt-8 flex flex-col gap-3">
        <h2 className="font-heading text-lg font-medium" id="historial">
          Historial
        </h2>
        {history.length <= 1 ? (
          <EmptyState
            description="Hay un solo snapshot: todavía no existe una serie con la que comparar precios o límites. La primera fila muestra lo que la fuente publicó en la recolección inicial."
            title="Sin historial"
          />
        ) : (
          <p className="text-muted-foreground text-sm">
            Cada fila es un snapshot fechado. Los cambios respecto del anterior se marcan en la
            última columna.
          </p>
        )}

        {history.length > 0 ? (
          <div className="border-border overflow-x-auto rounded-xl border">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">
                Historial de precios y contexto de {model.name}, del más viejo al más nuevo
              </caption>
              <thead className="bg-muted/40 text-muted-foreground text-xs">
                <tr>
                  <th className="px-3 py-2 font-medium" scope="col">
                    Fecha
                  </th>
                  <th className="px-3 py-2 font-medium" scope="col">
                    Entrada (1M)
                  </th>
                  <th className="px-3 py-2 font-medium" scope="col">
                    Salida (1M)
                  </th>
                  <th className="px-3 py-2 font-medium" scope="col">
                    Contexto
                  </th>
                  <th className="px-3 py-2 font-medium" scope="col">
                    Cambió
                  </th>
                </tr>
              </thead>
              <tbody className="divide-border divide-y">
                {history.map((point) => (
                  <tr key={point.capturedAt.toISOString()}>
                    <th className="px-3 py-2 font-normal" scope="row">
                      {formatDateTime(point.capturedAt)}
                    </th>
                    <td className="px-3 py-2">{formatPrice(point.inputPrice)}</td>
                    <td className="px-3 py-2">{formatPrice(point.outputPrice)}</td>
                    <td className="px-3 py-2">{formatContext(point.contextWindow)}</td>
                    <td className="text-muted-foreground px-3 py-2 text-xs">
                      {point.changed.length === 0
                        ? history.length === 1
                          ? "sin historial"
                          : "sin cambios"
                        : point.changed.map(fieldLabel).join(", ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      <section aria-labelledby="fuente" className="mt-8 flex flex-col gap-2">
        <h2 className="font-heading text-lg font-medium" id="fuente">
          Fuente
        </h2>
        {entity.canonicalUrl ? (
          <a
            className="text-primary focus-visible:ring-ring w-fit rounded text-sm underline underline-offset-4 focus-visible:ring-2 focus-visible:outline-none"
            href={entity.canonicalUrl}
            rel="noreferrer noopener"
            target="_blank"
          >
            {entity.canonicalUrl}
          </a>
        ) : (
          <p className="text-muted-foreground text-sm">Sin URL de fuente registrada.</p>
        )}
        <p className="text-muted-foreground text-xs">
          Última lectura:{" "}
          <time
            dateTime={new Date(model.lastUpdatedAt).toISOString()}
            title={formatDateTime(model.lastUpdatedAt)}
          >
            {formatRelativeTime(model.lastUpdatedAt)}
          </time>
          . Los campos que la fuente no publica se muestran como «sin dato», nunca como cero.
        </p>
      </section>
    </article>
  );
}

function HistoryFallback() {
  return (
    <div
      className="mx-auto flex w-full max-w-3xl flex-col gap-3 px-4 py-8 sm:px-6"
      aria-busy="true"
    >
      <Skeleton className="h-6 w-40" />
      <Skeleton className="h-10 w-2/3" />
      <Skeleton className="h-32 w-full" />
    </div>
  );
}

export default function ModelHistoryPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<HistoryFallback />}>
      <ModelHistoryBody params={params} />
    </Suspense>
  );
}
