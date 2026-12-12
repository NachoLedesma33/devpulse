"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { CHANGE_TYPE_LABELS } from "@/lib/changes/labels";
import type { ChangeType } from "@/lib/db/schema";
import { formatDateTime, formatRelativeTime } from "@/lib/utils";

interface LatestChange {
  id: string;
  externalKey: string;
  platformId: string;
  changeType: string;
  summary: string | null;
  detectedAt: string;
}

/** Últimos cambios reales para la landing; sin datos o con error no renderiza nada. */
export function LatestChanges() {
  const [changes, setChanges] = useState<LatestChange[]>([]);

  useEffect(() => {
    let ignore = false;
    const controller = new AbortController();
    fetch("/api/changes?limit=3", { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("changes unavailable");
        return response.json() as Promise<{ changes?: LatestChange[] }>;
      })
      .then((data) => {
        if (!ignore) setChanges(data.changes ?? []);
      })
      .catch(() => {
        if (!ignore) setChanges([]);
      });
    return () => {
      ignore = true;
      controller.abort();
    };
  }, []);

  if (changes.length === 0) return null;

  return (
    <section
      aria-labelledby="latest-changes-title"
      className="pointer-events-auto flex flex-col gap-2"
    >
      <h2 id="latest-changes-title" className="text-sm font-medium">
        Últimos cambios
      </h2>
      <ul className="border-border bg-card divide-y overflow-hidden rounded-xl border">
        {changes.map((item) => (
          <li key={item.id}>
            <Link
              className="hover:bg-muted/50 focus-visible:ring-ring flex items-baseline justify-between gap-3 px-4 py-3 transition-colors motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:outline-none"
              href={`/feed/${item.id}`}
            >
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{item.externalKey}</span>
                <span className="text-muted-foreground block truncate text-xs">
                  {item.summary ?? CHANGE_TYPE_LABELS[item.changeType as ChangeType]}
                </span>
              </span>
              <time
                className="text-muted-foreground shrink-0 text-xs"
                dateTime={item.detectedAt}
                title={formatDateTime(new Date(item.detectedAt))}
              >
                {formatRelativeTime(new Date(item.detectedAt))}
              </time>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
