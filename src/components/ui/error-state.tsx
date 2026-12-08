import type { ReactNode } from "react";
import { cn } from "cn";

export interface ErrorStateProps {
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}

/** Estado de error recuperable, anunciado por lectores de pantalla (F4-03). */
function ErrorState({ title, description, action, className }: ErrorStateProps) {
  return (
    <div
      className={cn(
        "border-destructive/40 bg-destructive/5 flex flex-col items-start gap-3 rounded-xl border p-6",
        className,
      )}
      data-slot="error-state"
      role="alert"
    >
      <h2 className="text-destructive font-heading text-base font-medium">{title}</h2>
      <p className="text-muted-foreground max-w-prose text-sm leading-relaxed">{description}</p>
      {action ? <div className="pt-1">{action}</div> : null}
    </div>
  );
}

export { ErrorState };
