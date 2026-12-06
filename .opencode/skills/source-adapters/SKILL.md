---
name: source-adapters
description: Contrato de adaptador, fixtures reales, SSRF y parseo de fuentes. Usar al agregar o cambiar una fuente de recolección (GitHub, RSS, catálogo de modelos, HTML).
---

# Source adapters

## Reglas

1. Un adaptador por fuente, en `src/lib/collectors/*.adapter.ts`, implementando la
   interfaz base: `fetch() → raw`, `parse(raw) → items normalizados`.
2. La salida de `parse` se valida con Zod antes de tocar la base. Nunca confiar en forma
   de la respuesta.
3. SSRF: resolver DNS, bloquear IP privadas/link-local, allowlist de dominios por fuente,
   no seguir redirecciones fuera de la allowlist, `timeout` y `maxBytes`.
4. Fixtures = respuestas reales recortadas. Prohibido inventar campos o valores.
5. Orden determinista de items (por `published_at` y `external_id`) para que el diff sea estable.
6. El adaptador no escribe en la base ni manda notificaciones: devuelve items.

## Formato de salida

- Archivos: adaptador, fixture y test del adaptador.
- Evidencia: comando + salida que muestra el fixture parseado a items válidos.

## Límites

- No interpreta impacto (eso es `change-detection` + intelligence).
- No envía notificaciones.
