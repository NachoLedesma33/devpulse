import { PAGE_SEO, pageMetadata } from "@/seo";
import Link from "next/link";
import { Suspense } from "react";

import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { getDb } from "@/lib/db/client";
import {
  getModelWithEntity,
  listModelOptions,
  type ModelOption,
  type ModelWithEntity,
} from "@/lib/db/repositories";
import {
  formatModelContext,
  formatModelFreeState,
  formatModelModality,
  formatModelPrice,
} from "@/lib/models/format";
import { formatRelativeTime } from "@/lib/utils";

export const metadata = pageMetadata(PAGE_SEO.compare);

type SearchParams = Record<string, string | string[] | undefined>;

function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

interface Row {
  label: string;
  value: (item: ModelWithEntity) => string;
  source: (item: ModelWithEntity) => string;
}

const ROWS: Row[] = [
  {
    label: "Proveedor",
    value: ({ model }) => model.provider,
    source: ({ entity }) => entity.canonicalUrl ?? "sin fuente",
  },
  {
    label: "Precio entrada (1M)",
    value: ({ model }) => formatModelPrice(model.inputPrice),
    source: ({ entity }) => entity.canonicalUrl ?? "sin fuente",
  },
  {
    label: "Precio salida (1M)",
    value: ({ model }) => formatModelPrice(model.outputPrice),
    source: ({ entity }) => entity.canonicalUrl ?? "sin fuente",
  },
  {
    label: "Moneda",
    value: ({ model }) => model.currency ?? "sin dato",
    source: ({ entity }) => entity.canonicalUrl ?? "sin fuente",
  },
  {
    label: "Contexto",
    value: ({ model }) => formatModelContext(model.contextWindow),
    source: ({ entity }) => entity.canonicalUrl ?? "sin fuente",
  },
  {
    label: "Modalidad",
    value: ({ model }) => formatModelModality(model.capabilities),
    source: ({ entity }) => entity.canonicalUrl ?? "sin fuente",
  },
  {
    label: "Estado precio",
    value: ({ model }) => formatModelFreeState(model.freeState),
    source: ({ entity }) => entity.canonicalUrl ?? "sin fuente",
  },
  {
    label: "Detectado",
    value: ({ model }) => formatRelativeTime(model.firstSeenAt),
    source: ({ entity }) => entity.canonicalUrl ?? "sin fuente",
  },
  {
    label: "Última lectura",
    value: ({ model }) => formatRelativeTime(model.lastUpdatedAt),
    source: ({ entity }) => entity.canonicalUrl ?? "sin fuente",
  },
];

function ModelSelect({
  name,
  label,
  options,
  selected,
  other,
}: {
  name: "a" | "b";
  label: string;
  options: ModelOption[];
  selected: string | undefined;
  other: string | undefined;
}) {
  const selectClass =
    "border-input bg-background focus-visible:ring-ring h-9 w-full min-w-0 rounded-md border px-2 text-sm focus-visible:ring-2 focus-visible:outline-none";
  return (
    <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs">
      <span className="text-muted-foreground font-medium">{label}</span>
      <select className={selectClass} defaultValue={selected ?? ""} name={name}>
        <option value="">Elegí un modelo</option>
        {options.map((option) => (
          <option key={option.id} value={option.id} disabled={option.id === other}>
            {option.provider} / {option.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function SourceCell({ url }: { url: string }) {
  if (url === "sin fuente") {
    return <span className="text-muted-foreground">sin fuente</span>;
  }
  return (
    <a
      className="text-primary focus-visible:ring-ring break-all rounded underline underline-offset-4 focus-visible:ring-2 focus-visible:outline-none"
      href={url}
      rel="noreferrer noopener"
      target="_blank"
    >
      fuente
    </a>
  );
}

async function CompareBody({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const a = one(sp.a);
  const b = one(sp.b);

  let options: ModelOption[] = [];
  let left: ModelWithEntity | undefined;
  let right: ModelWithEntity | undefined;
  let unavailable = false;
  try {
    const db = getDb();
    const [all, leftRow, rightRow] = await Promise.all([
      listModelOptions(db),
      a ? getModelWithEntity(db, a) : Promise.resolve(undefined),
      b ? getModelWithEntity(db, b) : Promise.resolve(undefined),
    ]);
    options = all;
    left = leftRow;
    right = rightRow;
  } catch {
    unavailable = true;
  }

  return (
    <div className="flex flex-col gap-6">
      <form action="/models/compare" className="flex flex-col gap-3" method="get">
        <div className="flex flex-col gap-3 sm:flex-row">
          <ModelSelect label="Modelo A" name="a" options={options} other={b} selected={a} />
          <ModelSelect label="Modelo B" name="b" options={options} other={a} selected={b} />
        </div>
        <div>
          <button
            className="bg-primary text-primary-foreground focus-visible:ring-ring inline-flex h-9 items-center rounded-md px-4 text-sm font-medium focus-visible:ring-2 focus-visible:outline-none"
            type="submit"
          >
            Comparar
          </button>
        </div>
      </form>

      {unavailable ? (
        <ErrorState
          description="No se pudo leer la base de datos. Verificá TURSO_DATABASE_URL en .env.local y que las migraciones estén aplicadas (npm run db:migrate)."
          title="Base de datos no disponible"
        />
      ) : !a || !b ? (
        <EmptyState
          description="Elegí dos modelos y presioná Comparar. Cada dato muestra su fuente."
          title="Seleccioná dos modelos"
        />
      ) : !left || !right ? (
        <ErrorState
          description="Uno o ambos modelos no existen. Volvé a elegir desde la lista."
          title="Modelo no encontrado"
        />
      ) : (
        <div className="border-border overflow-x-auto rounded-xl border">
          <table className="w-full min-w-[640px] text-left text-sm">
            <caption className="sr-only">
              Comparación entre {left.model.name} y {right.model.name}
            </caption>
            <thead className="bg-muted/40 text-muted-foreground text-xs">
              <tr>
                <th className="px-3 py-2 font-medium" scope="col">
                  Dato
                </th>
                <th className="px-3 py-2 font-medium" scope="col">
                  {left.model.name}
                </th>
                <th className="px-3 py-2 font-medium" scope="col">
                  Fuente A
                </th>
                <th className="px-3 py-2 font-medium" scope="col">
                  {right.model.name}
                </th>
                <th className="px-3 py-2 font-medium" scope="col">
                  Fuente B
                </th>
              </tr>
            </thead>
            <tbody className="divide-border divide-y">
              {ROWS.map((row) => (
                <tr key={row.label}>
                  <th className="text-muted-foreground px-3 py-2 font-medium" scope="row">
                    {row.label}
                  </th>
                  <td className="px-3 py-2">{row.value(left)}</td>
                  <td className="px-3 py-2 text-xs">
                    <SourceCell url={row.source(left)} />
                  </td>
                  <td className="px-3 py-2">{row.value(right)}</td>
                  <td className="px-3 py-2 text-xs">
                    <SourceCell url={row.source(right)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function CompareFallback() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true">
      <Skeleton className="h-10 w-full max-w-xl" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

export default function CompareModelsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <header className="mb-6 flex flex-col gap-2">
        <Link
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring w-fit rounded text-sm focus-visible:ring-2 focus-visible:outline-none"
          href="/models"
        >
          ← Volver a modelos
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Comparar modelos</h1>
        <p className="text-muted-foreground max-w-prose text-sm leading-relaxed">
          Comparación lado a lado. Cada dato muestra la fuente; si la fuente no lo publica, aparece
          «sin dato».
        </p>
      </header>
      <Suspense fallback={<CompareFallback />}>
        <CompareBody searchParams={searchParams} />
      </Suspense>
    </section>
  );
}
