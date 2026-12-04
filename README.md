# DevPulse

Inteligencia personal sobre el ecosistema de herramientas de desarrollo con IA: detecta qué cambió (modelos, precios, límites, releases, promociones), conserva el historial y manda un resumen cuando vos querés.

No es un agregador de noticias. Es un sistema de detección de cambios con evidencia.

**Estado actual:** arquitectura cerrada y documentada. **Sin código todavía.** El siguiente paso es la tarea F0-01 de `docs/IMPLEMENTATION_PLAN.md`.

---

## Documentación

| Documento                                                            | Para qué                                                                      |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| [`docs/SDD.md`](docs/SDD.md)                                         | Qué es el producto, arquitectura, alcance, esquema de datos                   |
| [`docs/IMPLEMENTATION_PLAN.md`](docs/IMPLEMENTATION_PLAN.md)         | **Empezar acá.** Tareas F0→F10, dependencias, criterios de aceptación y gates |
| [`docs/OPENCODE_AGENT_SETUP.md`](docs/OPENCODE_AGENT_SETUP.md)       | Agentes, skills, permisos y límites de ejecución                              |
| [`docs/GITHUB_CI_QUALITY_GATES.md`](docs/GITHUB_CI_QUALITY_GATES.md) | Workflows, umbrales, branch protection                                        |
| [`docs/DECISIONS.md`](docs/DECISIONS.md)                             | ADRs con la evidencia detrás de cada decisión                                 |
| [`docs/STATUS.md`](docs/STATUS.md)                                   | Estado por fase (se actualiza al cerrar cada una)                             |

---

## Stack

Next.js (App Router) · TypeScript estricto · Tailwind + shadcn/ui · Drizzle + Turso/libSQL · Motion · Recharts · Zod · Vitest + Playwright · GitHub Actions · Vercel Hobby.

Sin backend separado, sin contenedores, sin proceso permanente.

---

## Cómo trabaja un agente en este repo

1. Leer la tarjeta de tarea en `docs/IMPLEMENTATION_PLAN.md` (una por sesión).
2. Cargar `controlled-loops` y la skill del área.
3. Escribir el test que falla, implementar, `npm run verify`.
4. Reportar con el formato de cierre y **evidencia ejecutada**.
5. El humano pushea. El CI decide si está terminado.

Si el CI está rojo, el roadmap está bloqueado. Sin excepciones.

---

## Requisitos previos (para F0-01)

- Node 22
- Cuenta Turso (gratuita) + `turso db create devpulse` — el diseño no depende de la cuota exacta, pero confirmá el límite vigente al crear la base
- Cuenta de Gmail con 2FA activo (para el App Password del envío de resúmenes)
- Repo en GitHub (privado por defecto; ver ADR-003 por el presupuesto de minutos de Actions)

---

## Decisiones que conviene leer antes de tocar código

- **ADR-004:** el email va por SMTP + App Password, no por Gmail API. Un cliente OAuth en "Testing" muere a los 7 días (scope restringido).
- **ADR-005:** Ollama no puede alcanzarse desde Vercel. Producción clasifica con reglas deterministas.
- **ADR-003:** GitHub Actions dispara la recolección; Vercel Hobby solo permite un cron diario.
- **ADR-009:** `main` protegida con checks obligatorios y 0 approvals (un solo mantenedor).
