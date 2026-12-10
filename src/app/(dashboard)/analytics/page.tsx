import { PAGE_SEO, pageMetadata } from "@/seo";
import { connection } from "next/server";
import { Suspense } from "react";

import { ChangesTimeline } from "@/components/charts/changes-timeline";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { buildTimeline, timelineWindowStart, type TimelinePoint } from "@/lib/changes/timeline";
import { getDb } from "@/lib/db/client";
import { searchChanges } from "@/lib/db/repositories";

export const metadata = pageMetadata(PAGE_SEO.analytics);

const WINDOW_DAYS = 15;

async function AnalyticsBody() {
  // Depende de la hora actual: se renderiza por request, no en build.
  await connection();

  let points: TimelinePoint[] = [];
  let unavailable = false;
  let hasChanges = false;

  try {
    const db = getDb();
    const from = timelineWindowStart(WINDOW_DAYS);
    const rows = await searchChanges(db, { from, limit: 1000 });
    hasChanges = rows.length > 0;
    points = buildTimeline(
      rows.map((row) => row.change.detectedAt),
      WINDOW_DAYS,
    );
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

  if (!hasChanges) {
    return (
      <EmptyState
        description={`Sin cambios detectados en los últimos ${WINDOW_DAYS} días, así que no hay nada que graficar. La recolección corre cada 30 minutos.`}
        title="Todavía no hay datos"
      />
    );
  }

  return <ChangesTimeline data={points} />;
}

function AnalyticsFallback() {
  return <Skeleton className="h-64 w-full" />;
}

export default function AnalyticsPage() {
  return (
    <section className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6">
      <header className="mb-6 flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Analítica</h1>
        <p className="text-muted-foreground max-w-prose text-sm leading-relaxed">
          Volumen de cambios detectados en los últimos {WINDOW_DAYS} días. Sin datos no se dibuja un
          gráfico en cero: se muestra un estado vacío explícito.
        </p>
      </header>

      <Suspense fallback={<AnalyticsFallback />}>
        <AnalyticsBody />
      </Suspense>
    </section>
  );
}
