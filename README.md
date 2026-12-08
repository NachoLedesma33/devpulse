# DevPulse

Inteligencia personal sobre el ecosistema de herramientas de desarrollo con IA: detecta qué cambió
(modelos, precios, límites, releases, promociones), conserva el historial y manda un resumen cuando
vos querés. No es un agregador de noticias: es un sistema de detección de cambios con evidencia.

**Estado:** Fase 0 (arquitectura y esqueleto) casi cerrada. Stack, CI, protección de `main`, entorno
validado, headers de seguridad, estructura de capas y configuración de OpenCode ya están en pie. Las
features de producto arrancan en Fase 1 según el plan.

---

## Requisitos

- **Node 22+** (CI usa Node 22; probado también en 24) y npm.
- Navegador de Playwright para los e2e: `npx playwright install chromium`.
- Cuentas/valores externos solo cuando la fase los necesita: Turso (base de datos), GitHub PAT de
  lectura (recolección), Gmail con 2FA + App Password (email). Los detalles están en `.env.example`.

---

## Puesta en marcha (local)

```bash
npm ci
cp .env.example .env.local       # completar valores; .env.local está gitignored
mkdir -p .tmp                    # base libSQL local (file:./.tmp/dev.db)
npm run dev                      # http://localhost:3000
```

Sin `.env.local` la app **compila** igual (la validación de entorno es perezosa; ver
`src/config/env.ts`), pero cualquier ruta que necesite la base o el correo fallará con un mensaje
que nombra la variable faltante. Para correr todo el gate local hace falta completar las requeridas.

---

## Comandos

| Comando             | Qué hace                                                               |
| ------------------- | ---------------------------------------------------------------------- |
| `npm run dev`       | Servidor de desarrollo (Turbopack).                                    |
| `npm run build`     | Build de producción.                                                   |
| `npm start`         | Sirve el build en el puerto 3000.                                      |
| `npm run verify`    | format:check + lint + typecheck + unit + build. **El gate principal.** |
| `npm run test:unit` | Tests unitarios (Vitest).                                              |
| `npm run test:e2e`  | e2e (Playwright) contra `next build && next start` en el puerto 3100.  |
| `npm run lint`      | ESLint (incluye el lint de fronteras de capas, ADR-001).               |
| `npm run format`    | Prettier `--write` sobre el repo.                                      |
| `npm run typecheck` | `tsc --noEmit`.                                                        |

Gate completo antes de un PR:

```bash
npm run verify && npm run test:e2e
```

---

## Stack

Next.js (App Router) · TypeScript estricto · Tailwind + shadcn/ui · Drizzle + Turso/libSQL · Motion ·
Recharts · Zod · Vitest + Playwright · GitHub Actions · Vercel Hobby.

Monolito modular con capas **`app → services → core → data`** (ADR-001). `src/lib` es la capa core
(incluye `db`) y no puede importar `app`, `components` ni `next`; el lint lo impide y hay test de que
la regla falla. Sin backend separado, sin contenedores, sin proceso permanente.

---

## Estructura

```
src/
  app/            rutas (App Router) y route handlers
  components/     UI (shadcn/ui en components/ui)
  lib/            core: db, collectors, engines, notifications, retention, security, validation
  config/         env.ts (validación Zod de process.env)
  hooks/ types/
tests/            unit · integration · e2e
drizzle/          migraciones generadas (commiteadas)
.opencode/        agentes y skills del agente (ver docs/OPENCODE_AGENT_SETUP.md)
docs/             SDD, plan, ADRs, gates de CI, estado
```

---

## Cómo trabaja un agente en este repo

1. Leer **una** tarjeta de `docs/IMPLEMENTATION_PLAN.md` (una por sesión).
2. Cargar la skill `controlled-loops` y la del área.
3. Escribir el test que falla, implementar lo mínimo, `npm run verify`.
4. Reportar con el formato de cierre y **evidencia ejecutada** (comando + salida).
5. El humano pushea; el CI decide si está terminado. CI rojo = roadmap bloqueado.

Reglas del agente, agentes disponibles y límites de ejecución: `docs/OPENCODE_AGENT_SETUP.md`.

---

## Flujo de trabajo (Git)

`main` está protegida: no se pushea directo (ni siquiera admins). Todo va **branch → PR → checks →
squash merge**. Checks obligatorios: `quality` y `e2e`. Ver ADR-009 y
`docs/GITHUB_CI_QUALITY_GATES.md`.

---

## Documentación

| Documento                                                            | Para qué                                                    |
| -------------------------------------------------------------------- | ----------------------------------------------------------- |
| [`docs/SDD.md`](docs/SDD.md)                                         | Qué es el producto, arquitectura, alcance, esquema de datos |
| [`docs/IMPLEMENTATION_PLAN.md`](docs/IMPLEMENTATION_PLAN.md)         | **Empezar acá.** Tareas F0–F10, dependencias y criterios    |
| [`docs/OPENCODE_AGENT_SETUP.md`](docs/OPENCODE_AGENT_SETUP.md)       | Agentes, skills, permisos y límites de ejecución            |
| [`docs/GITHUB_CI_QUALITY_GATES.md`](docs/GITHUB_CI_QUALITY_GATES.md) | Workflows, umbrales, branch protection                      |
| [`docs/DECISIONS.md`](docs/DECISIONS.md)                             | ADRs con la evidencia detrás de cada decisión               |
| [`docs/STATUS.md`](docs/STATUS.md)                                   | Estado por fase (se actualiza al cerrar cada una)           |

---

## Decisiones que conviene leer antes de tocar código

- **ADR-004:** el email va por SMTP + App Password, no por Gmail API (OAuth en "Testing" muere a los 7 días).
- **ADR-005:** Ollama no es alcanzable desde Vercel; producción clasifica con reglas deterministas.
- **ADR-003:** GitHub Actions dispara la recolección; Vercel Hobby solo permite un cron diario.
- **ADR-009:** `main` protegida con checks obligatorios y 0 approvals (un solo mantenedor).
