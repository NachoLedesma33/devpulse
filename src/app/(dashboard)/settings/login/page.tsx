import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";

import { ADMIN_SESSION_COOKIE, verifySession } from "@/lib/security/admin-auth";

import { LoginForm } from "./login-form";

export const metadata: Metadata = {
  title: "Ingresar",
  description: "Ingreso de administrador a los ajustes de DevPulse.",
  robots: { index: false, follow: false },
};

async function LoginBody() {
  await connection();

  const secret = process.env.ADMIN_SECRET;
  const token = (await cookies()).get(ADMIN_SESSION_COOKIE)?.value;
  if (secret && verifySession(token, secret)) {
    redirect("/settings");
  }

  return (
    <section className="mx-auto w-full max-w-xl px-4 py-8 sm:px-6">
      <header className="mb-6 flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Ingresar</h1>
        <p className="text-muted-foreground max-w-prose text-sm leading-relaxed">
          Los ajustes requieren sesión de administrador. Hay un máximo de intentos fallidos por
          ventana: si te bloquea el límite, esperá unos minutos.
        </p>
      </header>
      <LoginForm />
    </section>
  );
}

function LoginFallback() {
  return (
    <section className="mx-auto w-full max-w-xl px-4 py-8 sm:px-6" aria-busy="true">
      <div className="flex flex-col gap-3">
        <Skeleton className="h-9 w-1/3" />
        <Skeleton className="h-24 w-full" />
      </div>
    </section>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<LoginFallback />}>
      <LoginBody />
    </Suspense>
  );
}
