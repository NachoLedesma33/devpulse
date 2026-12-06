---
name: ci-quality-gates
description: Workflows de GitHub Actions, checks requeridos y presupuesto de minutos. Usar al tocar .github, el pipeline o la branch protection.
---

# CI quality gates

## Reglas

1. Checks requeridos en `main`: `quality` (format, lint, typecheck, unit+coverage, build) y
   `e2e` (Playwright chromium). Ambos bloquean el merge (branch protection, ADR-009).
2. Actions fijadas a major (`@vN`); no `@master`. Dependabot para subirlas.
3. Cada job con `timeout-minutes` acotado: el CI es la autoridad, no debe colgarse.
4. Sin secretos en logs ni en el workflow. Build y tests corren sin `.env` real (env Zod es
   perezoso). Si un job necesita un secreto, es señal de acoplamiento a revisar.
5. Repo público: runners estándar sin cuota; priorizar jobs cortos y en paralelo.
6. `concurrency` para cancelar runs viejos del mismo PR.

## Formato de salida

- Diff del workflow + qué check cambia + evidencia (URL de run o salida local).

## Límites

- No debilita un check para "destrabar". Si un check es ruidoso, se arregla o se justifica.
- No hace push ni merge.
