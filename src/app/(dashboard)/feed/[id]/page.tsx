import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SeverityBadge } from "@/components/changes/severity-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { CHANGE_TYPE_LABELS } from "@/lib/changes/labels";
import { getDb } from "@/lib/db/client";
import { getChangeDetail } from "@/lib/db/repositories";
import type { ChangeType, Severity } from "@/lib/db/schema";
import { formatDateTime, formatRelativeTime } from "@/lib/utils";
import { detailMetadata } from "@/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  let title = "Detalle del cambio";
  try {
    const detail = await getChangeDetail(getDb(), id);
    if (detail) title = `${detail.entity.externalKey} — cambio detectado`;
  } catch {
    // Sin base de datos disponible: se mantiene el título genérico.
  }
  return detailMetadata({ path: `/feed/${id}`, title });
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
}

function renderFieldValue(value: unknown): string {
  if (value && typeof value === "object" && "from" in value && "to" in value) {
    const pair = value as { from: unknown; to: unknown };
    return `${formatValue(pair.from)} → ${formatValue(pair.to)}`;
  }
  return formatValue(value);
}

async function ChangeDetailBody({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  let detail: Awaited<ReturnType<typeof getChangeDetail>>;
  try {
    detail = await getChangeDetail(getDb(), id);
  } catch {
    detail = undefined;
  }
  if (!detail) notFound();

  const { change, entity, snapshot } = detail;
  const fieldEntries = Object.entries(change.changedFields ?? {});

  return (
    <article className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <Link
        className="text-muted-foreground hover:text-foreground focus-visible:ring-ring rounded text-sm focus-visible:ring-2 focus-visible:outline-none"
        href="/feed"
      >
        ← Volver al feed
      </Link>

      <header className="mt-4 flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <SeverityBadge severity={change.severity as Severity} />
          <span className="text-muted-foreground text-xs">
            {entity.platformId} · {entity.entityType} · {entity.externalKey}
          </span>
        </div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          {CHANGE_TYPE_LABELS[change.changeType as ChangeType]}
        </h1>
        <p className="text-muted-foreground text-sm">
          Detectado{" "}
          <time
            dateTime={new Date(change.detectedAt).toISOString()}
            title={formatDateTime(change.detectedAt)}
          >
            {formatRelativeTime(change.detectedAt)}
          </time>
        </p>
      </header>

      <section aria-labelledby="hecho" className="mt-8 flex flex-col gap-3">
        <h2 className="font-heading text-lg font-medium" id="hecho">
          Hecho
        </h2>
        <p className="text-sm leading-relaxed">{change.summary ?? "Sin resumen registrado."}</p>
        {fieldEntries.length > 0 ? (
          <dl className="border-border divide-border divide-y rounded-xl border text-sm">
            {fieldEntries.map(([key, value]) => (
              <div className="flex flex-col gap-1 p-3 sm:flex-row sm:justify-between" key={key}>
                <dt className="text-muted-foreground font-mono text-xs">{key}</dt>
                <dd className="break-words">{renderFieldValue(value)}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </section>

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        <EmptyState
          description="Esta versión registra solo hechos verificables. La interpretación se agrega en una fase posterior, con su fuente."
          title="Interpretación"
        />
        <EmptyState
          description="Sin hipótesis registrada. Cuando exista, se mostrará separada del hecho y de la interpretación."
          title="Hipótesis"
        />
      </div>

      <section aria-labelledby="evidencia" className="mt-8 flex flex-col gap-3">
        <h2 className="font-heading text-lg font-medium" id="evidencia">
          Evidencia
        </h2>
        <ul className="text-sm">
          {change.evidenceUrl ? (
            <li>
              <span className="text-muted-foreground">Fuente: </span>
              <a
                className="text-primary focus-visible:ring-ring rounded underline underline-offset-4 focus-visible:ring-2 focus-visible:outline-none"
                href={change.evidenceUrl}
                rel="noreferrer noopener"
                target="_blank"
              >
                {change.evidenceUrl}
              </a>
            </li>
          ) : (
            <li className="text-muted-foreground">Sin URL de evidencia registrada.</li>
          )}
          {snapshot ? (
            <li className="mt-1">
              <span className="text-muted-foreground">Hash del snapshot: </span>
              <code className="font-mono text-xs break-all">{snapshot.contentHash}</code>
            </li>
          ) : null}
        </ul>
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

export default function ChangeDetailPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<DetailFallback />}>
      <ChangeDetailBody params={params} />
    </Suspense>
  );
}
