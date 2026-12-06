---
name: testing-strategy
description: Qué testear y en qué nivel, fixtures y mocks. Usar al escribir o corregir tests de DevPulse.
---

# Testing strategy

## Niveles

1. **Unit** (`tests/unit`, Vitest): funciones puras del core — normalizador, hash, diff,
   clasificación determinística, validación Zod. Rápidas, sin red ni base.
2. **Integración** (`tests/integration`): libSQL en archivo temporal, nunca la base remota.
   Cubre repositorios, migraciones, retención y constraints.
3. **E2E** (`tests/e2e`, Playwright): contra `next build && next start` en un puerto fijo.
   Cubre rutas, headers y flujo crítico.

## Reglas

1. Un bug se reproduce con un test que falla antes del fix.
2. No cambiar el assert para que pase; si el criterio está mal, se corrige la tarjeta.
3. HTTP externo siempre simulado (fixtures reales, no inventados).
4. Aserción por comportamiento observable, no por implementación interna.
5. Cada test nuevo declara qué regresión previene.

## Formato de salida

- Nombre del test + nivel + qué protege.
- Comando y resultado (`vitest run`, `playwright test`).

## Límites

- No define arquitectura ni UI.
- No reemplaza los quality gates del CI.
