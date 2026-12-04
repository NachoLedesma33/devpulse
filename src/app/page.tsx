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
      <dl className="grid gap-4 text-sm sm:grid-cols-2">
        <div className="border-border bg-surface rounded-lg border p-4">
          <dt className="font-medium">Estado</dt>
          <dd className="text-muted-foreground mt-1">
            Sin producto todavía. El plan de implementación arranca en F0-01.
          </dd>
        </div>
        <div className="border-border bg-surface rounded-lg border p-4">
          <dt className="font-medium">Documentación</dt>
          <dd className="text-muted-foreground mt-1">
            <code className="font-mono text-xs">docs/IMPLEMENTATION_PLAN.md</code>
          </dd>
        </div>
      </dl>
    </main>
  );
}
