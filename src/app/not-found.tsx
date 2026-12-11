import type { Metadata } from "next";
import Link from "next/link";

import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "404 — Página no encontrada",
  description: "La ruta que buscás no existe en DevPulse.",
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center gap-5 px-6 py-24 text-center">
      <p className="font-mono text-6xl font-semibold tracking-tight" aria-hidden="true">
        404
      </p>
      <h1 className="text-2xl font-semibold tracking-tight">Esta página no existe (todavía)</h1>
      <p className="text-muted-foreground max-w-prose text-base leading-relaxed">
        Puede que la dirección haya cambiado o que la sección aún esté en construcción. El radar
        sigue funcionando: volvé al feed para ver los últimos cambios detectados.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button asChild>
          <Link href="/feed">Ir al feed</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/">Inicio</Link>
        </Button>
      </div>
    </main>
  );
}
