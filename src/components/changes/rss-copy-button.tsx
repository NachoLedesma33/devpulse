"use client";

import { Rss } from "lucide-react";
import * as React from "react";

/**
 * Botón RSS del feed: copia la URL pública del XML al portapapeles.
 * Navegar directo vuelca el XML crudo en el navegador; un lector RSS
 * necesita la URL, no la página. El `href` queda para copiar con el
 * menú contextual o abrir en otra pestaña.
 */
export function RssCopyButton() {
  const [status, setStatus] = React.useState<string | null>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  async function handleClick(event: React.MouseEvent<HTMLAnchorElement>) {
    event.preventDefault();
    const url = `${window.location.origin}/feed/rss.xml`;
    timer.current = setTimeout(() => setStatus(null), 3000);
    try {
      await navigator.clipboard.writeText(url);
      setStatus("¡URL copiada!");
    } catch {
      setStatus(url);
    }
  }

  return (
    <span className="inline-flex w-fit flex-wrap items-center gap-1.5">
      <a
        className="text-muted-foreground hover:text-foreground focus-visible:ring-ring inline-flex w-fit items-center gap-1.5 rounded text-xs font-medium focus-visible:ring-2 focus-visible:outline-none"
        href="/feed/rss.xml"
        title="Copiar URL del feed RSS para tu lector"
        aria-label="Copiar URL del feed RSS"
        onClick={handleClick}
      >
        <Rss aria-hidden="true" className="size-3.5" />
        RSS
      </a>
      {status ? (
        <span role="status" className="text-muted-foreground text-xs break-all">
          {status}
        </span>
      ) : null}
    </span>
  );
}
