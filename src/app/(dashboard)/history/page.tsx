import type { Metadata } from "next";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Historial",
  description:
    "El archivo completo de cambios por herramienta o modelo: línea de tiempo de precios, versiones y capacidades.",
  robots: { index: false, follow: false },
};

export default function HistoryPage() {
  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">Historial</h1>
      <p className="text-muted-foreground mt-2 max-w-prose">
        Acá va a vivir el archivo completo: la línea de tiempo de cada herramienta o modelo, con
        todos sus precios, versiones y cambios desde la primera detección. El feed muestra lo
        reciente; el historial va a mostrar el recorrido entero.
      </p>
      <Card className="mt-8">
        <CardHeader>
          <CardTitle>En construcción</CardTitle>
          <CardDescription>
            Estamos preparando esta sección. Mientras tanto, los cambios más recientes ya están en
            el feed.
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
