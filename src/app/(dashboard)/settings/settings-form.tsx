"use client";

import { useRouter } from "next/navigation";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { RETENTION_DAYS, type RetentionDays } from "@/lib/retention/policy";

export function SettingsForm({ current }: { current: RetentionDays }) {
  const router = useRouter();
  const [value, setValue] = React.useState(String(current));
  const [error, setError] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState(false);
  const [pending, setPending] = React.useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    setSaved(false);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: "retentionDays", value: Number(value) }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(data?.error ?? "No se pudo guardar el ajuste.");
        return;
      }
      setSaved(true);
      router.refresh();
    } catch {
      setError("No se pudo contactar al servidor. Probá de nuevo.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={onSubmit}>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-muted-foreground font-medium">Retención del historial (días)</span>
        <select
          className="border-input bg-background focus-visible:ring-ring h-9 rounded-md border px-2 text-sm focus-visible:ring-2 focus-visible:outline-none"
          onChange={(event) => {
            setValue(event.target.value);
            setSaved(false);
          }}
          value={value}
        >
          {RETENTION_DAYS.map((days) => (
            <option key={days} value={days}>
              {days} días
            </option>
          ))}
        </select>
      </label>
      <p className="text-muted-foreground text-xs leading-relaxed">
        Al vencer, la limpieza borra cambios no marcados como fijados, lecturas sin referencias y
        corridas viejas. Los cambios fijados y las proyecciones vigentes se conservan.
      </p>
      {error ? (
        <p className="text-destructive text-sm" role="alert">
          {error}
        </p>
      ) : null}
      {saved ? (
        <p className="text-primary text-sm" role="status">
          Ajuste guardado.
        </p>
      ) : null}
      <div>
        <Button disabled={pending} type="submit">
          {pending ? "Guardando…" : "Guardar"}
        </Button>
      </div>
    </form>
  );
}

export function LogoutButton() {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);

  async function onClick() {
    setPending(true);
    try {
      await fetch("/api/admin/logout", { method: "POST" });
    } catch {
      // Aunque falle el pedido, se vuelve al login: la cookie no valida del lado cliente.
    }
    router.push("/settings/login");
    router.refresh();
  }

  return (
    <Button disabled={pending} onClick={onClick} type="button" variant="outline">
      {pending ? "Saliendo…" : "Cerrar sesión"}
    </Button>
  );
}
