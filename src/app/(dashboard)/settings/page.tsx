import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { getDb } from "@/lib/db/client";
import { getRetentionDays } from "@/lib/db/settings";
import { ADMIN_SESSION_COOKIE, verifySession } from "@/lib/security/admin-auth";

import { LogoutButton, SettingsForm } from "./settings-form";

export const metadata: Metadata = {
  title: "Ajustes",
  description: "Preferencias del radar: retención del historial. Requiere sesión de administrador.",
  robots: { index: false, follow: false },
};

async function SettingsBody() {
  await connection();

  const secret = process.env.ADMIN_SECRET;
  const token = (await cookies()).get(ADMIN_SESSION_COOKIE)?.value;
  const authenticated = Boolean(secret && verifySession(token, secret));

  if (!authenticated) {
    return (
      <section className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
        <header className="mb-6 flex flex-col gap-2">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Ajustes</h1>
          <p className="text-muted-foreground max-w-prose text-sm leading-relaxed">
            Los ajustes del radar solo se pueden ver y cambiar con sesión de administrador.
          </p>
        </header>
        <Card>
          <CardHeader>
            <CardTitle>Necesitás sesión de administrador</CardTitle>
            <CardDescription>
              Ingresá con la contraseña de administrador para configurar la retención del historial.
            </CardDescription>
          </CardHeader>
        </Card>
        <div className="mt-6">
          <Button asChild>
            <Link href="/settings/login">Ingresar</Link>
          </Button>
        </div>
      </section>
    );
  }

  let retentionDays: Awaited<ReturnType<typeof getRetentionDays>> | undefined;
  let unavailable = false;
  try {
    retentionDays = await getRetentionDays(getDb());
  } catch {
    unavailable = true;
  }

  return (
    <section className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <header className="mb-6 flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Ajustes</h1>
        <p className="text-muted-foreground max-w-prose text-sm leading-relaxed">
          Sesión de administrador activa. Estos valores se aplican en la próxima corrida programada
          (la limpieza de retención corre por fuera de la web).
        </p>
      </header>

      {unavailable || retentionDays === undefined ? (
        <ErrorState
          description="No se pudieron leer los ajustes guardados. Verificá TURSO_DATABASE_URL en .env.local y que las migraciones estén aplicadas (npm run db:migrate)."
          title="Ajustes no disponibles"
        />
      ) : (
        <div className="flex flex-col gap-6">
          <SettingsForm current={retentionDays} />
          <div className="border-border border-t pt-6">
            <LogoutButton />
          </div>
        </div>
      )}
    </section>
  );
}

function SettingsFallback() {
  return (
    <section className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6" aria-busy="true">
      <div className="flex flex-col gap-3">
        <Skeleton className="h-9 w-1/3" />
        <Skeleton className="h-24 w-full" />
      </div>
    </section>
  );
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<SettingsFallback />}>
      <SettingsBody />
    </Suspense>
  );
}
