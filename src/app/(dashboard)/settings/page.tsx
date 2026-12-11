import type { Metadata } from "next";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Ajustes",
  description:
    "Preferencias del radar: severidad mínima a vigilar, resumen por email y frecuencia de recolección.",
  robots: { index: false, follow: false },
};

export default function SettingsPage() {
  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">Ajustes</h1>
      <p className="text-muted-foreground mt-2 max-w-prose">
        Acá vas a poder configurar el radar a tu medida: qué severidad de cambio te interesa
        vigilar, cada cuánto llega el resumen por email y con qué frecuencia se recolectan las
        fuentes. Requiere sesión de administrador.
      </p>
      <Card className="mt-8">
        <CardHeader>
          <CardTitle>En construcción</CardTitle>
          <CardDescription>
            Estamos preparando esta sección. Mientras tanto, el radar ya está recolectando y
            clasificando cambios en el feed.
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
