# DevPulse

**El radar del ecosistema de IA para desarrollo.**

Detecta qué cambió —modelos nuevos, precios, límites, releases, promociones— y te lo muestra
ordenado, con la evidencia a un clic. Sin que tengas que revisar diez sitios todos los días.

> 🚀 **Demo en vivo:** `[LINK_A_LA_DEMO]` <!-- reemplazar por la URL pública de Vercel -->

---

## El problema

El ecosistema de herramientas de IA cambia **todos los días**: un modelo baja de precio, otro
desaparece del catálogo, una herramienta publica una versión nueva, un plan gratuito suma límites.
Seguir ese ritmo a mano lleva horas… y aun así siempre hay algo que se te escapa.

## Qué es DevPulse

DevPulse monitorea fuentes públicas de herramientas y modelos de IA, compara cada publicación
contra la anterior y registra cada cambio con **fecha, nivel de importancia y enlace a la fuente**.
No es un agregador de noticias: es un sistema de detección de cambios verificables.

- 🔁 **Recolecta cada 30 minutos** desde fuentes públicas: releases de GitHub, feeds RSS y
  catálogos públicos de modelos.
- 🔍 **Compara y clasifica**: cada cambio se guarda con su severidad (crítico → informativo) y
  la explicación de qué cambió.
- 🧾 **Siempre con evidencia**: cada detección enlaza a la fuente original. Nada de "dijeron por
  ahí".

## ¿Para quién es?

- Desarrolladores que eligen herramientas y modelos semana a semana.
- Equipos que necesitan saber si el precio de su proveedor cambió, sin enterarse por la factura.
- Curiosos del ecosistema que quieren ver cómo se mueve, todo junto y en un solo lugar.

## Qué podés explorar

| Sección         | Qué muestra                                                             |
| --------------- | ----------------------------------------------------------------------- |
| **Feed**        | Los últimos cambios detectados, ordenados por fecha y severidad         |
| **Modelos**     | Catálogo con precios, ventana de contexto y capacidades                 |
| **Comparar**    | Dos modelos lado a lado: precio, contexto y capacidades                 |
| **Releases**    | Últimas versiones publicadas por las herramientas monitoreadas          |
| **Promociones** | Ofertas, planes gratuitos y cambios de precio vigentes o próximos       |
| **Analítica**   | Tendencias: qué tipo de cambios dominan y cómo evoluciona el ecosistema |

## Ejemplos de lo que detecta

- El precio de un modelo sube (o baja) de un día para el otro.
- Un modelo nuevo entra al catálogo, o uno conocido deja de estar disponible.
- Una herramienta publica una nueva versión con notas de cambios.
- Aparece una promoción o un plan gratuito con límites nuevos.

## Estado del proyecto

En desarrollo activo. Ya recolecta de fuentes reales y muestra el historial completo de cambios
detectados. Las próximas secciones (historial detallado por entidad, transparencia de fuentes y
ajustes del radar) están en construcción.

---

## Para desarrolladores

Stack: **Next.js (App Router) · TypeScript · Tailwind + shadcn/ui · Drizzle + Turso/libSQL ·
GitHub Actions · Vercel**. Sin backend separado ni procesos permanentes: la recolección corre
programada en GitHub Actions cada 30 minutos y la web se sirve desde Vercel.

### Puesta en marcha (local)

```bash
npm ci
cp .env.example .env.local   # completar valores; .env.local está gitignored
mkdir -p .tmp                # base libSQL local (file:./.tmp/dev.db)
npm run dev                  # http://localhost:3000
```

Sin `.env.local` la app compila igual (la validación de entorno es perezosa), pero las rutas que
necesitan la base fallarán nombrando la variable faltante.

### Comandos clave

| Comando              | Qué hace                                                      |
| -------------------- | ------------------------------------------------------------- |
| `npm run dev`        | Servidor de desarrollo (Turbopack)                            |
| `npm run collect`    | Corre una recolección completa contra las fuentes             |
| `npm run db:inspect` | Conteos y últimos snapshots de la base                        |
| `npm run db:backup`  | Exporta la base a JSON (con fecha)                            |
| `npm run verify`     | Gate principal: formato, lint, tipos, tests unitarios y build |
| `npm run test:e2e`   | Tests end-to-end con Playwright                               |

### Estructura

```
src/
  app/            rutas (App Router) y route handlers
  components/     UI (shadcn/ui en components/ui)
  lib/            core: db, collectors, engines, notifications, retention, security, validation
  config/         validación de variables de entorno (Zod)
tests/            unit · e2e
drizzle/          migraciones generadas (commiteadas)
docs/             SDD, plan de implementación, ADRs, gates de CI, runbook
```

La capa core (`src/lib`) no puede importar `app`, `components` ni `next`: lo impone el lint
(ADR-001). Todo cambio entra por **branch → PR → CI verde → squash merge** sobre `main` protegida.

### Documentación

| Documento                                                            | Para qué                                                   |
| -------------------------------------------------------------------- | ---------------------------------------------------------- |
| [`docs/RUNBOOK.md`](docs/RUNBOOK.md)                                 | Qué hacer si el cron falla, caduca un token o se cae la DB |
| [`docs/IMPLEMENTATION_PLAN.md`](docs/IMPLEMENTATION_PLAN.md)         | Plan por fases F0–F10 y criterios de aceptación            |
| [`docs/SDD.md`](docs/SDD.md)                                         | Diseño del producto y arquitectura                         |
| [`docs/DECISIONS.md`](docs/DECISIONS.md)                             | Decisiones de arquitectura (ADRs) con su evidencia         |
| [`docs/GITHUB_CI_QUALITY_GATES.md`](docs/GITHUB_CI_QUALITY_GATES.md) | CI, umbrales de calidad y checklist de producción          |
| [`docs/STATUS.md`](docs/STATUS.md)                                   | Estado por fase                                            |
