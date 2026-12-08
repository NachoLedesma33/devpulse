import { cn } from "cn";

import { SEVERITY_LABELS } from "@/lib/changes/labels";
import type { Severity } from "@/lib/db/schema";

const TONE: Record<Severity, string> = {
  critical: "border-destructive/50 bg-destructive/10 text-destructive",
  high: "border-destructive/40 bg-destructive/5 text-destructive",
  medium: "border-primary/40 bg-primary/10 text-foreground",
  low: "border-border bg-muted text-muted-foreground",
  info: "border-border bg-muted text-muted-foreground",
};

/** Insignia de severidad con tokens de tema (sin colores literales). */
export function SeverityBadge({ severity, className }: { severity: Severity; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium",
        TONE[severity],
        className,
      )}
    >
      {SEVERITY_LABELS[severity]}
    </span>
  );
}
