import type { Metadata } from "next";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { Suspense } from "react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { getDb } from "@/lib/db/client";
import { getNotificationSettings, getRetentionDays } from "@/lib/db/settings";
import { ADMIN_SESSION_COOKIE, verifySession } from "@/lib/security/admin-auth";

import { EmailPreviewButton, LogoutButton, SettingsForm } from "./settings-form";

export const metadata: Metadata = {
  title: "Ajustes",
  description: "Preferencias del radar: retención del historial. Solo lectura en la demo pública.",
  robots: { index: false, follow: false },
};

async function SettingsBody() {
  await connection();

  const secret = process.env.ADMIN_SECRET;
  const token = (await cookies()).get(ADMIN_SESSION_COOKIE)?.value;
  const authenticated = Boolean(secret && verifySession(token, secret));

  if (!authenticated) {
    let publicRetentionDays: Awaited<ReturnType<typeof getRetentionDays>> | undefined;
    let publicNotifications: Awaited<ReturnType<typeof getNotificationSettings>> | undefined;
    let publicUnavailable = false;
    try {
      const db = getDb();
      [publicRetentionDays, publicNotifications] = await Promise.all([
        getRetentionDays(db),
        getNotificationSettings(db),
      ]);
    } catch {
      publicUnavailable = true;
    }
    const frequencyLabel = publicNotifications
      ? { daily: "Diario", weekly: "Semanal", off: "Pausado" }[publicNotifications.frequency]
      : undefined;
    const severityLabel = publicNotifications
      ? {
          critical: "Crítica",
          high: "Alta",
          medium: "Media",
          low: "Baja",
          info: "Informativa",
        }[publicNotifications.minSeverity]
      : undefined;
    return (
      <section className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
        <header className="mb-6 flex flex-col gap-2">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Ajustes</h1>
          <p className="text-muted-foreground max-w-prose text-sm leading-relaxed">
            La app es abierta para lectura; los ajustes no se editan desde la web en esta demo.
          </p>
        </header>
        <Card>
          <CardHeader>
            <CardTitle>Configuración actual</CardTitle>
            <CardDescription>
              Solo lectura pública. Editar requiere sesión de administrador; los valores se aplican
              en la próxima corrida programada.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {publicUnavailable || !publicRetentionDays || !publicNotifications ? (
              <p className="text-muted-foreground text-sm">
                No se pudieron leer los valores actuales.
              </p>
            ) : (
              <dl className="grid gap-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-muted-foreground">Retención del historial</dt>
                  <dd className="font-medium">{publicRetentionDays} días</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Resumen por email</dt>
                  <dd className="font-medium">
                    {frequencyLabel} ·{" "}
                    {publicNotifications.recipient
                      ? "destinatario configurado"
                      : "sin destinatario"}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Severidad mínima</dt>
                  <dd className="font-medium">{severityLabel}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Máximo de ítems</dt>
                  <dd className="font-medium">{publicNotifications.maxItems}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Plataformas incluidas</dt>
                  <dd className="font-medium">
                    {publicNotifications.platforms.length
                      ? publicNotifications.platforms.join(", ")
                      : "Todas"}
                  </dd>
                </div>
              </dl>
            )}
          </CardContent>
        </Card>
      </section>
    );
  }

  let retentionDays: Awaited<ReturnType<typeof getRetentionDays>> | undefined;
  let notificationRecipient: string | null = null;
  let unavailable = false;
  try {
    retentionDays = await getRetentionDays(getDb());
    notificationRecipient = (await getNotificationSettings(getDb())).recipient;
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
            <EmailPreviewButton recipient={notificationRecipient} />
          </div>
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
