---
name: change-detection
description: Reglas para normalizar, hashear y diferenciar snapshots. Usar al tocar el detector de cambios, snapshots o deduplicación.
---

# Change detection

## Reglas

1. Normalizar antes de comparar: orden estable de campos, `trim`, colapsar espacios,
   descartar campos volátiles (contadores, timestamps de render) que generan ruido.
2. Identidad: `hash` del contenido normalizado. Cambio = `hash` distinto al snapshot anterior.
3. Centinelas: booleanos/pares clave que no deberían cambiar nunca; si cambian, hay
   cambio de estructura de la fuente, no de contenido: reportarlo como incidencia.
4. Dedupe por `(source, external_id, hash)`. Un mismo item no dispara dos veces.
5. Clasificación determinística primero; el LLM es complementario y opcional (ADR-007).
6. Todo hash usa la misma función y codificación en todo el proyecto.

## Formato de salida

- Por item: `{ source, external_id, change_kind, hash_prev, hash_next }`.
- Casos de borde cubiertos con nombre de test y qué regresión previenen.

## Límites

- No interpreta impacto de negocio (eso es intelligence).
- No envía notificaciones.
