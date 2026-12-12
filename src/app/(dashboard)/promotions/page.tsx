import { PAGE_SEO, pageMetadata } from "@/seo";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { getDb } from "@/lib/db/client";
import { listPromotions, type PromotionWithEntity } from "@/lib/db/repositories";
import {
  classifyPromotion,
  formatPromotionDate,
  promotionRelativeNote,
  promotionStatusLabel,
  promotionStatusNote,
} from "@/lib/models/promotions";

export const metadata = pageMetadata(PAGE_SEO.promotions);

function PromotionRow({ row }: { row: PromotionWithEntity }) {
  const { promotion, entity, model } = row;
  const window = { startsAt: promotion.startsAt, endsAt: promotion.endsAt };
  const status = classifyPromotion(window);
  const note = promotionStatusNote(window);
  const relativeNote = promotionRelativeNote(window);

  return (
    <li className="border-border bg-card rounded-xl border p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{entity.externalKey}</span>
        <span className="border-border text-muted-foreground rounded-full border px-2 py-0.5 text-xs">
          {entity.platformId}
        </span>
        <span className="border-border bg-muted text-muted-foreground rounded-full border px-2 py-0.5 text-xs font-medium">
          {promotionStatusLabel(status)}
        </span>
      </div>
      <dl className="text-muted-foreground mt-3 grid gap-2 text-xs sm:grid-cols-3">
        <div>
          <dt className="font-medium">Inicio</dt>
          <dd className="text-foreground">{formatPromotionDate(promotion.startsAt)}</dd>
        </div>
        <div>
          <dt className="font-medium">Fin</dt>
          <dd className="text-foreground">{formatPromotionDate(promotion.endsAt)}</dd>
        </div>
        <div>
          <dt className="font-medium">Condiciones</dt>
          <dd className="text-foreground">
            {promotion.conditions?.trim() ? promotion.conditions : "sin condiciones declaradas"}
          </dd>
        </div>
      </dl>
      {relativeNote ? (
        <p className="text-foreground mt-3 text-xs font-medium">{relativeNote}</p>
      ) : null}
      {note ? <p className="text-muted-foreground mt-3 text-xs">{note}</p> : null}
      <div className="mt-3 flex flex-wrap gap-4">
        {model ? (
          <Link
            className="text-primary focus-visible:ring-ring rounded text-xs underline underline-offset-4 focus-visible:ring-2 focus-visible:outline-none"
            href={`/models/${model.id}`}
          >
            Ver modelo e historial
          </Link>
        ) : null}
        {promotion.sourceUrl ? (
          <a
            className="text-primary focus-visible:ring-ring rounded text-xs underline underline-offset-4 focus-visible:ring-2 focus-visible:outline-none"
            href={promotion.sourceUrl}
            rel="noreferrer noopener"
            target="_blank"
          >
            Ver aviso en la fuente
          </a>
        ) : null}
      </div>
    </li>
  );
}

async function PromotionsBody() {
  // Depende de la fecha actual para clasificar la vigencia.
  await connection();

  let rows: PromotionWithEntity[] = [];
  let unavailable = false;
  try {
    rows = await listPromotions(getDb());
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
        description="No hay promociones registradas. Solo se afirma «activa» cuando la fuente declara fechas de inicio y fin que cubren hoy; sin fechas el estado queda como «sin fechas declaradas»."
        title="Sin promociones registradas"
      />
    );
  }

  const undated = rows.filter((row) => !row.promotion.startsAt && !row.promotion.endsAt).length;

  return (
    <div className="flex flex-col gap-4">
      <p aria-live="polite" className="text-muted-foreground text-xs">
        {rows.length === 1 ? "1 promoción" : `${rows.length} promociones`}
        {undated > 0
          ? ` · ${undated} sin fechas declaradas por la fuente (no se afirman como activas)`
          : ""}
      </p>
      <ul className="flex flex-col gap-3">
        {rows.map((row) => (
          <PromotionRow key={row.promotion.id} row={row} />
        ))}
      </ul>
    </div>
  );
}

function PromotionsFallback() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true">
      <Skeleton className="h-5 w-48" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}

export default function PromotionsPage() {
  return (
    <section className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6">
      <header className="mb-6 flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Promociones</h1>
        <p className="text-muted-foreground max-w-prose text-sm leading-relaxed">
          Una promoción figura como activa solo si la fuente declara fechas que cubren hoy. Si el
          aviso no publica fechas, el estado queda como «sin fechas declaradas»: no se afirma
          vigencia a partir del texto.
        </p>
      </header>
      <Suspense fallback={<PromotionsFallback />}>
        <PromotionsBody />
      </Suspense>
    </section>
  );
}
