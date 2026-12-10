import { ExternalLink } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ThemeSwitcher } from "@/components/theme/theme-switcher";
import { PAGE_SEO, pageMetadata } from "@/seo";

export const metadata = pageMetadata(PAGE_SEO.home);

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-6 px-6 py-24">
      <p className="text-muted-foreground font-mono text-xs tracking-widest uppercase">
        Fase 0 · esqueleto
      </p>
      <h1 className="text-4xl font-semibold tracking-tight">DevPulse</h1>
      <p className="text-muted-foreground max-w-prose text-base leading-relaxed">
        Inteligencia sobre el ecosistema de herramientas de desarrollo con IA. Detecta qué cambió,
        conserva el historial y envía un resumen cuando lo pedís.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Estado</CardTitle>
            <CardDescription>
              Sin producto todavía. El plan de implementación arranca en F0-01.
            </CardDescription>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Documentación</CardTitle>
            <CardDescription>
              <code className="font-mono text-xs">docs/IMPLEMENTATION_PLAN.md</code>
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button asChild>
          <a href="https://github.com/NachoLedesma33/devpulse" rel="noreferrer" target="_blank">
            Ver repositorio
            <ExternalLink aria-hidden="true" />
          </a>
        </Button>
        <Button disabled variant="outline">
          Dashboard en F4
        </Button>
      </div>
      <ThemeSwitcher />
    </main>
  );
}
