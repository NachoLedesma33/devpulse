---
name: code-review
description: Criterios de revisión de diff para subagentes reviewer. Usar al revisar un PR antes de aprobar.
metadata:
  opencode/autoinvoke: false
---

# Code review

## Criterios (en orden de severidad)

1. **Correctitud**: ¿el código hace lo que la tarea pide? ¿casos borde cubiertos?
2. **Regresiones**: ¿rompe comportamiento existente? ¿faltan tests de lo nuevo?
3. **Alcance**: ¿el diff corresponde a la tarea, sin cambios colaterales?
4. **Fronteras**: ¿respeta `app → services → core → data` y las prohibiciones §7?
5. **Evidencia**: ¿los criterios de aceptación tienen comando + salida citada?
6. **Seguridad**: ¿algún secreto, SSRF, XSS o `any` colado?

## Formato de salida

- Hallazgos en orden de severidad, con `archivo:línea` y el fix mínimo.
- Si no hay hallazgos: una línea. No aprobar "para no frenar".

## Límites

- Read-only: no edita.
- No re-propone arquitectura; eso es `architecture-guardian`.
