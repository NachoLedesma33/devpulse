"use client";

import { useRouter } from "next/navigation";
import * as React from "react";

import { Button } from "@/components/ui/button";

export interface ModelFilterValues {
  provider?: string | undefined;
  freeState?: string | undefined;
  minContext?: string | undefined;
}

interface ModelFiltersProps {
  providers: string[];
  current: ModelFilterValues;
  resultCount: number;
}

const CONTEXT_OPTIONS = [
  { value: "32768", label: "32k tokens" },
  { value: "131072", label: "128k tokens" },
  { value: "200000", label: "200k tokens" },
  { value: "1000000", label: "1M tokens" },
];

/** Filtros del catálogo con estado en la URL (F5-02). */
export function ModelFilters({ providers, current, resultCount }: ModelFiltersProps) {
  const router = useRouter();
  const [filters, setFilters] = React.useState<ModelFilterValues>(current);

  function update(patch: Partial<ModelFilterValues>) {
    const next: ModelFilterValues = { ...filters, ...patch };
    setFilters(next);

    const params = new URLSearchParams();
    if (next.provider) params.set("provider", next.provider);
    if (next.freeState) params.set("free", next.freeState);
    if (next.minContext) params.set("context", next.minContext);
    const qs = params.toString();
    router.push(qs ? `/models?${qs}` : "/models", { scroll: false });
  }

  function clear() {
    setFilters({});
    router.push("/models", { scroll: false });
  }

  const selectClass =
    "border-input bg-background focus-visible:ring-ring h-8 rounded-md border px-2 text-sm focus-visible:ring-2 focus-visible:outline-none";

  return (
    <div className="flex flex-col gap-3" role="search" aria-label="Filtros de modelos">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs">
          <span className="text-muted-foreground font-medium">Proveedor</span>
          <select
            className={selectClass}
            onChange={(event) => update({ provider: event.target.value || undefined })}
            value={filters.provider ?? ""}
          >
            <option value="">Todos</option>
            {providers.map((provider) => (
              <option key={provider} value={provider}>
                {provider}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-xs">
          <span className="text-muted-foreground font-medium">Precio</span>
          <select
            className={selectClass}
            onChange={(event) => update({ freeState: event.target.value || undefined })}
            value={filters.freeState ?? ""}
          >
            <option value="">Todos</option>
            <option value="free">Gratis</option>
            <option value="paid">Pago</option>
            <option value="unknown">Sin precio informado</option>
          </select>
        </label>

        <label className="flex flex-col gap-1 text-xs">
          <span className="text-muted-foreground font-medium">Contexto mínimo</span>
          <select
            className={selectClass}
            onChange={(event) => update({ minContext: event.target.value || undefined })}
            value={filters.minContext ?? ""}
          >
            <option value="">Cualquiera</option>
            {CONTEXT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        <Button onClick={clear} type="button" variant="outline">
          Limpiar
        </Button>
      </div>
      <p aria-live="polite" className="text-muted-foreground text-xs">
        {resultCount === 1 ? "1 modelo" : `${resultCount} modelos`}
      </p>
    </div>
  );
}
