import { ExternalLink } from "lucide-react";
import Link from "next/link";

import { LatestChanges } from "@/components/changes/latest-changes";
import { ThemeSwitcher } from "@/components/theme/theme-switcher";
import { BackgroundRippleEffect } from "@/components/ui/background-ripple-effect";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PAGE_SEO, pageMetadata } from "@/seo";

export const metadata = pageMetadata(PAGE_SEO.home);

const SECTIONS = [
  {
    href: "/feed",
    title: "Feed",
    description: "Últimos cambios detectados en herramientas, modelos y releases.",
  },
  {
    href: "/models",
    title: "Modelos",
    description: "Catálogo con precios, ventana de contexto y capacidades.",
  },
  {
    href: "/releases",
    title: "Releases",
    description: "Versiones publicadas por las herramientas monitoreadas.",
  },
  {
    href: "/promotions",
    title: "Promociones",
    description: "Precios, límites y promociones vigentes o próximas.",
  },
  {
    href: "/analytics",
    title: "Analítica",
    description: "Tendencias e historial del ecosistema relevado.",
  },
] as const;

export default function Home() {
  return (
    <>
      <div aria-hidden="true" className="fixed inset-0 z-0 overflow-hidden">
        <BackgroundRippleEffect />
      </div>
      <main className="pointer-events-none relative z-10 mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-6 px-6 py-24">
        <p className="text-muted-foreground font-mono text-xs tracking-widest uppercase">
          Radar del ecosistema de IA
        </p>
        <h1 className="text-4xl font-semibold tracking-tight">DevPulse</h1>
        <p className="text-muted-foreground max-w-prose text-base leading-relaxed">
          Inteligencia sobre el ecosistema de herramientas de desarrollo con IA. Detecta qué cambió,
          conserva el historial y envía un resumen cuando lo pedís.
        </p>
        <LatestChanges />
        <div className="pointer-events-auto grid gap-4 sm:grid-cols-2">
          {SECTIONS.map((section) => (
            <Card key={section.href} className="relative transition-shadow hover:shadow-md">
              <CardHeader>
                <CardTitle>{section.title}</CardTitle>
                <CardDescription>{section.description}</CardDescription>
              </CardHeader>
              <Link
                href={section.href}
                className="focus-visible:ring-ring absolute inset-0 rounded-[inherit] focus-visible:ring-2 focus-visible:ring-inset focus-visible:outline-none"
              >
                <span className="sr-only">{section.title}</span>
              </Link>
            </Card>
          ))}
        </div>
        <div className="pointer-events-auto flex flex-wrap items-center gap-3">
          <Button asChild>
            <Link href="/feed">Ir al feed</Link>
          </Button>
          <Button asChild variant="outline">
            <a href="https://github.com/NachoLedesma33/devpulse" rel="noreferrer" target="_blank">
              Ver repositorio
              <ExternalLink aria-hidden="true" />
            </a>
          </Button>
        </div>
        <div className="pointer-events-auto">
          <ThemeSwitcher />
        </div>
      </main>
    </>
  );
}
