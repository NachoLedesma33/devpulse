"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, type ReactNode } from "react";

import { ThemeSwitcher } from "@/components/theme/theme-switcher";
import { BackgroundRippleEffect } from "@/components/ui/background-ripple-effect";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/feed", label: "Feed", ready: true },
  { href: "/models", label: "Modelos", ready: true },
  { href: "/releases", label: "Releases", ready: true },
  { href: "/promotions", label: "Promociones", ready: true },
  { href: "/history", label: "Historial", ready: true },
  { href: "/analytics", label: "Analítica", ready: true },
  { href: "/sources", label: "Fuentes", ready: true },
  { href: "/settings", label: "Ajustes", ready: true },
] as const;

/**
 * Shell responsive (F4-02). En mobile (<md) la navegación va en barra inferior
 * fija con scroll horizontal; en ≥md pasa a barra lateral.
 */
function isActivePath(pathname: string | null, href: string): boolean {
  return pathname === href || Boolean(pathname?.startsWith(`${href}/`));
}

function DesktopNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Secciones" className="hidden md:block">
      <ul className="flex flex-wrap gap-1 md:flex-col">
        {NAV.map((item) => {
          const active = isActivePath(pathname, item.href);
          return (
            <li key={item.href}>
              <Link
                className={cn(
                  "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-ring block rounded-md px-3 py-1.5 text-sm transition-colors motion-reduce:transition-none focus-visible:ring-2 focus-visible:outline-none",
                  active && "bg-sidebar-accent text-sidebar-accent-foreground font-medium",
                )}
                href={item.href}
                aria-current={active ? "page" : undefined}
                prefetch={item.ready}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function MobileNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Secciones móviles"
      className="border-border bg-sidebar text-sidebar-foreground fixed inset-x-0 bottom-0 z-40 border-t md:hidden"
    >
      <ul className="flex gap-1 overflow-x-auto px-2 py-2">
        {NAV.map((item) => {
          const active = isActivePath(pathname, item.href);
          return (
            <li key={item.href} className="shrink-0">
              <Link
                className={cn(
                  "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-ring block rounded-md px-3 py-1.5 text-xs whitespace-nowrap transition-colors motion-reduce:transition-none focus-visible:ring-2 focus-visible:outline-none",
                  active && "bg-sidebar-accent text-sidebar-accent-foreground font-medium",
                )}
                href={item.href}
                aria-current={active ? "page" : undefined}
                prefetch={item.ready}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <BackgroundRippleEffect cellSize={72} interactive={false} />
      </div>
      <aside
        aria-label="Navegación principal"
        className="border-border bg-sidebar text-sidebar-foreground relative z-10 flex flex-col gap-6 border-b p-4 md:w-64 md:shrink-0 md:border-r md:border-b-0"
      >
        <Link
          className="font-heading focus-visible:ring-ring rounded text-lg font-semibold tracking-tight focus-visible:ring-2 focus-visible:outline-none"
          href="/"
        >
          DevPulse
        </Link>
        <ThemeSwitcher />
        <Suspense fallback={null}>
          <DesktopNav />
        </Suspense>
      </aside>
      <main className="relative z-10 min-w-0 flex-1 pb-16 md:pb-0">{children}</main>
      <Suspense fallback={null}>
        <MobileNav />
      </Suspense>
    </div>
  );
}
