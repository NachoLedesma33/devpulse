import * as React from "react";
import { cn } from "cn";

/** Placeholder de carga (F4-03). Respeta `prefers-reduced-motion`. */
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      aria-hidden="true"
      className={cn("bg-muted animate-pulse rounded-md motion-reduce:animate-none", className)}
      data-slot="skeleton"
      {...props}
    />
  );
}

export { Skeleton };
