"use client";

import { useRouter } from "next/navigation";
import * as React from "react";

import { Button } from "@/components/ui/button";
import {
  CHANGE_TYPE_LABELS,
  CHANGE_TYPE_ORDER,
  SEVERITY_LABELS,
  SEVERITY_ORDER,
} from "@/lib/changes/labels";

export interface FeedFilterValues {
  platformId?: string | undefined;
  changeType?: string | undefined;
  severity?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
  q?: string | undefined;
}

interface FeedFiltersProps {
  platforms: { id: string; name: string }[];
  current: FeedFilterValues;
  resultCount: number;
}

/** Filtros del feed con estado en la URL (F4-04): compartible y recargable. */
export function FeedFilters({ platforms, current, resultCount }: FeedFiltersProps) {
  const router = useRouter();
  const [filters, setFilters] = React.useState<FeedFilterValues>(current);
  const [query, setQuery] = React.useState(current.q ?? "");

  function update(patch: Partial<FeedFilterValues>) {
    const next: FeedFilterValues = { ...filters, ...patch };
    setFilters(next);

    const params = new URLSearchParams();
    if (next.platformId) params.set("platform", next.platformId);
    if (next.changeType) params.set("type", next.changeType);
    if (next.severity) params.set("severity", next.severity);
    if (next.from) params.set("from", next.from);
    if (next.to) params.set("to", next.to);
    if (next.q) params.set("q", next.q);
    const qs = params.toString();
    router.push(qs ? `/feed?${qs}` : "/feed", { scroll: false });
  }

  function applyQuery() {
    update({ q: query.trim() || undefined });
  }

  function clear() {
    setFilters({});
    setQuery("");
    router.push("/feed", { scroll: false });
  }

  const selectClass =
    "border-input bg-background focus-visible:ring-ring h-8 rounded-md border px-2 text-sm focus-visible:ring-2 focus-visible:outline-none";

  return (
    <div className="flex flex-col gap-3" role="search" aria-label="Filtros del feed">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs">
          <span className="text-muted-foreground font-medium">Buscar</span>
          <input
            className={`${selectClass} w-48`}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                applyQuery();
              }
            }}
            placeholder="Entidad, resumen…"
            type="search"
            value={query}
          />
        </label>
        <Button className="h-8" onClick={applyQuery} type="button" variant="outline">
          Buscar
        </Button>

        <label className="flex flex-col gap-1 text-xs">
          <span className="text-muted-foreground font-medium">Plataforma</span>
          <select
            className={selectClass}
            onChange={(event) => update({ platformId: event.target.value || undefined })}
            value={filters.platformId ?? ""}
          >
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
          <select
            className={selectClass}
            onChange={(event) => update({ changeType: event.target.value || undefined })}
            value={filters.changeType ?? ""}
          >
            <option value="">Todos</option>
            {CHANGE_TYPE_ORDER.map((type) => (
              <option key={type} value={type}>
                {CHANGE_TYPE_LABELS[type]}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-xs">
          <span className="text-muted-foreground font-medium">Severidad</span>
          <select
            className={selectClass}
            onChange={(event) => update({ severity: event.target.value || undefined })}
            value={filters.severity ?? ""}
          >
            <option value="">Todas</option>
            {SEVERITY_ORDER.map((severity) => (
              <option key={severity} value={severity}>
                {SEVERITY_LABELS[severity]}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-xs">
          <span className="text-muted-foreground font-medium">Desde</span>
          <input
            className={selectClass}
            onChange={(event) => update({ from: event.target.value || undefined })}
            type="date"
            value={filters.from ?? ""}
          />
        </label>

        <label className="flex flex-col gap-1 text-xs">
          <span className="text-muted-foreground font-medium">Hasta</span>
          <input
            className={selectClass}
            onChange={(event) => update({ to: event.target.value || undefined })}
            type="date"
            value={filters.to ?? ""}
          />
        </label>

        <Button onClick={clear} type="button" variant="outline">
          Limpiar
        </Button>
      </div>
      <p aria-live="polite" className="text-muted-foreground text-xs">
        {resultCount === 1 ? "1 cambio" : `${resultCount} cambios`}
      </p>
    </div>
  );
}
