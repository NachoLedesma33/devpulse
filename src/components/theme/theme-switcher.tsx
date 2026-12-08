"use client";

import * as React from "react";
import { cn } from "cn";

/** Paletas disponibles (F4-01). `default` usa los tokens neutros de :root/.dark. */
export const THEMES = [
  { id: "default", label: "Neutro" },
  { id: "oceano", label: "Océano" },
  { id: "bosque", label: "Bosque" },
  { id: "violeta", label: "Violeta" },
  { id: "ambar", label: "Ámbar" },
] as const;

export const THEME_STORAGE_KEY = "devpulse-theme";

function applyTheme(id: string) {
  document.documentElement.dataset.theme = id;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, id);
  } catch {
    // Sin localStorage (modo privado extremo) la paleta dura solo la sesión.
  }
  listeners.forEach((listener) => listener());
}

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot() {
  return document.documentElement.dataset.theme ?? "default";
}

function getServerSnapshot() {
  return "default";
}

/**
 * Selector de paleta (F4-01). Cambia `data-theme` en `<html>` sin recargar y
 * persiste la elección en `localStorage`. Accesible: grupo etiquetado y
 * `aria-pressed` por botón.
 */
export function ThemeSwitcher({ className }: { className?: string }) {
  const theme = React.useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <span
        className="text-muted-foreground font-mono text-[0.7rem] tracking-widest uppercase"
        id="paleta-label"
      >
        Paleta
      </span>
      <div aria-labelledby="paleta-label" className="flex flex-wrap gap-1.5" role="group">
        {THEMES.map((t) => (
          <button
            aria-pressed={theme === t.id}
            className={cn(
              "focus-visible:ring-ring rounded-full border px-2.5 py-1 text-xs transition-colors motion-reduce:transition-none focus-visible:ring-2 focus-visible:outline-none",
              theme === t.id
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-background hover:bg-muted",
            )}
            key={t.id}
            onClick={() => applyTheme(t.id)}
            type="button"
          >
            {t.label}
          </button>
        ))}
      </div>
    </div>
  );
}
