---
name: data-layer
description: Esquema Drizzle, migraciones, índices, retención y transacciones. Usar al tocar src/lib/db, migraciones o el módulo retention.
---

# Data layer

## Reglas

1. Esquema en `src/lib/db/schema.ts` con Drizzle (`dialect: "turso"`, `drizzle-orm/libsql`).
   SQL solo vive en esta capa (ADR-002); nunca en componentes.
2. Migraciones generadas con `drizzle-kit` y commiteadas en `drizzle/`. No editar a mano
   una migración ya aplicada.
3. Cada acceso tiene su índice. Toda query debe poder explicar por qué es eficiente
   (índice o tabla pequeña por diseño).
4. Invariantes por constraint, no por código: p. ej. `UNIQUE(period_start)` para que un
   período nunca se envíe dos veces.
5. Retención transaccional y respeta `pinned`: 15/30 días según política (ADR-008);
   nunca borrar lo marcado como fijado.
6. Dev/local usa SQLite en archivo (`file:./.tmp/...`); integración usa archivo temporal,
   nunca la base remota.

## Formato de salida

- Cambio de esquema + migración + test que valida el constraint o la query.

## Límites

- No construye UI ni endpoints.
- No decide producto; solo integridad y rendimiento del dato.
