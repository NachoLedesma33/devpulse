import type { ReactNode } from "react";
import { cn } from "cn";

export interface EmptyStateProps {
  title: string;
  /** Explica QUÉ falta y QUÉ hacer (F4-03). */
  description: string;
  action?: ReactNode;
  className?: string;
}

/** Estado vacío explícito: nunca se inventan datos (F4-03). */
function EmptyState({ title, description, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        "border-border bg-card/50 flex flex-col items-start gap-3 rounded-xl border border-dashed p-6",
        className,
      )}
      data-slot="empty-state"
      role="status"
    >
      <h2 className="font-heading text-base font-medium">{title}</h2>
      <p className="text-muted-foreground max-w-prose text-sm leading-relaxed">{description}</p>
      {action ? <div className="pt-1">{action}</div> : null}
    </div>
  );
}

export { EmptyState };
