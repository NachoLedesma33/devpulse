import Link from "next/link";
import type { ReactNode } from "react";

import { ThemeSwitcher } from "@/components/theme/theme-switcher";

const NAV = [
  { href: "/feed", label: "Feed", ready: true },
  { href: "/models", label: "Modelos", ready: false },
  { href: "/releases", label: "Releases", ready: false },
  { href: "/promotions", label: "Promociones", ready: false },
  { href: "/history", label: "Historial", ready: false },
  { href: "/analytics", label: "Analítica", ready: true },
  { href: "/sources", label: "Fuentes", ready: false },
  { href: "/settings", label: "Ajustes", ready: false },
] as const;

/**
 * Shell responsive (F4-02). En mobile (<md) la nav envuelve en varias líneas
 * para no producir scroll horizontal a 375 px; en ≥md pasa a barra lateral.
 */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside
        aria-label="Navegación principal"
        className="border-border bg-sidebar text-sidebar-foreground flex flex-col gap-6 border-b p-4 md:w-64 md:shrink-0 md:border-r md:border-b-0"
      >
        <Link
          className="font-heading focus-visible:ring-ring rounded text-lg font-semibold tracking-tight focus-visible:ring-2 focus-visible:outline-none"
          href="/"
        >
          DevPulse
        </Link>
        <ThemeSwitcher />
        <nav aria-label="Secciones">
          <ul className="flex flex-wrap gap-1 md:flex-col">
            {NAV.map((item) => (
              <li key={item.href}>
                <Link
                  className="hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-ring block rounded-md px-3 py-1.5 text-sm transition-colors motion-reduce:transition-none focus-visible:ring-2 focus-visible:outline-none"
                  href={item.href}
                  prefetch={item.ready}
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </aside>
      <main className="min-w-0 flex-1">{children}</main>
    </div>
  );
}
