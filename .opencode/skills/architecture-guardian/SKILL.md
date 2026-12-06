---
name: architecture-guardian
description: Fronteras de capas, dirección de dependencias y alcance antes de implementar algo estructural. Usar al planificar o revisar un cambio que toque la arquitectura.
---

# Architecture guardian

## Reglas

1. Dirección única: `app → services → core → data`. `src/lib` es core (incluye `db`);
   nunca importa `app`, `components` ni `next` (ADR-001, verificado por ESLint).
2. Un solo runtime Next.js. Nada de FastAPI, workers permanentes, colas ni procesos
   que deban sobrevivir entre requests.
3. Un solo ORM (Drizzle) y un solo cliente HTTP del core. No introducir Prisma, Axios,
   Redux, Zustand ni equivalentes.
4. Una tarea entra en ≤4 archivos y ≤250 líneas de diff. Si no, se parte.
5. Si la tarea no encaja, se propone un ADR; no se reescribe el SDD para justificarla.

## Formato de salida

- Veredicto: `APROBADO` o `RECHAZADO`.
- Un motivo por punto incumplido, en una línea.
- Si hay que partir la tarea, la reescritura en tarjetas numeradas.

## Límites

- No escribe código de producción.
- No decide prioridad de producto; solo coherencia técnica.
