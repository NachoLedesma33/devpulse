---
name: ui-design-system
description: Autoridad visual de DevPulse (ADR-010): tokens, tipografía, espaciado, radios, movimiento y paletas. Usar al construir o revisar cualquier interfaz.
---

# UI design system

Autoridad visual única. Si otra skill de diseño (frontend-design, high-end-visual-design,
emil-design-eng, web-design-guidelines) contradice estos tokens, pierde.

## Reglas

1. Cero colores literales. Solo variables CSS del tema (`--background`, `--foreground`,
   `--primary`, etc.). Nada de `#hex` ni `rgb()` en componentes.
2. Tipografía y espaciado de una escala fija; no inventar tamaños sueltos por componente.
3. Toda vista implementa cuatro estados: loading, empty, error y partial/data incompleta.
4. Motion respeta `prefers-reduced-motion` y no anima listas grandes.
5. Accesibilidad no opcional: foco visible, navegación por teclado, labels, contraste AA.
6. No inventar datos de ejemplo para "que se vea lleno".

## Formato de salida

- Componente + lista de tokens usados.
- Captura o descripción de los cuatro estados.

## Límites

- No define lógica de datos.
- No reemplaza `web-quality` (metadata, SEO, headers) ni `testing-strategy`.
