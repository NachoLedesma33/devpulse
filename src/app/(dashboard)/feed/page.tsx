import type { Metadata } from "next";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Feed" };

export default function FeedPage() {
  return (
    <section className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6">
      <header className="mb-6 flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Feed de cambios</h1>
        <p className="text-muted-foreground max-w-prose text-sm leading-relaxed">
          Cambios detectados en el ecosistema, agrupados y con su evidencia. Cada entrada separa el
          hecho de la interpretación.
        </p>
      </header>
      <EmptyState
        action={
          <Button asChild>
            <Link href="/sources">Revisar fuentes</Link>
          </Button>
        }
        description="Todavía no hay cambios registrados. La recolección corre cada 30 minutos: en cuanto una fuente habilitada cambie, el cambio aparece acá con su fecha de detección y el link al origen."
        title="Todavía no hay cambios"
      />
    </section>
  );
}
