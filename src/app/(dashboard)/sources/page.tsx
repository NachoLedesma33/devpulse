import type { Metadata } from "next";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Fuentes",
  description:
    "Transparencia total: qué fuentes monitorea DevPulse, cada cuánto y con qué resultado en la última corrida.",
  robots: { index: false, follow: false },
};

export default function SourcesPage() {
  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">Fuentes</h1>
      <p className="text-muted-foreground mt-2 max-w-prose">
        DevPulse no inventa datos: cada cambio viene de una fuente pública (releases de GitHub,
        feeds RSS, catálogos de precios). Esta sección va a mostrar, en vivo, qué se está
        monitoreando, cada cuánto y cómo fue la última corrida de cada fuente.
      </p>
      <Card className="mt-8">
        <CardHeader>
          <CardTitle>En construcción</CardTitle>
          <CardDescription>
            Estamos preparando esta sección. Mientras tanto, el detalle de cada cambio con su
            evidencia está en el feed.
          </CardDescription>
        </CardHeader>
      </Card>
      <div className="mt-6">
        <Button asChild>
          <Link href="/feed">Ver el feed</Link>
        </Button>
      </div>
    </div>
  );
}
