# DevPulse — Plan de Implementación

Documento de ejecución para el agente. No describe la visión (eso es `SDD.md`): describe **qué hacer, en qué orden, cómo se verifica y cuándo se detiene**.

- Cada tarea tiene ID, dependencias, archivos, criterio de aceptación y comando de verificación.
- Una tarea sin evidencia ejecutada no está hecha.
- Una fase con gate rojo bloquea la siguiente. Sin excepciones.
- Si una tarea revela que el SDD está mal, se escribe un ADR en `DECISIONS.md` y se pausa; no se improvisa arquitectura dentro de la tarea.

---

## 0. Reglas del juego

### 0.1 Tamaño de tarea

| Límite                             | Valor                             |
| ---------------------------------- | --------------------------------- |
| Archivos tocados por tarea         | ≤ 4 (2 ideal)                     |
| Líneas de diff                     | ≤ 250                             |
| Iteraciones de corrección por gate | ≤ 2, después se detiene y reporta |
| Duración objetivo                  | ≤ 30 min de trabajo del agente    |

Si la tarea no entra, se parte. Una tarea grande es un riesgo, no una eficiencia.

### 0.2 Formato obligatorio de tarjeta

```md
### F3-02 — Detección de cambios de precio

**Objetivo:** una variación de precio en un snapshot genera exactamente un `PRICE_CHANGED`.
**Depende de:** F3-01
**Archivos:** src/lib/engines/change-detector.ts · tests/unit/change-detector.test.ts
**Aceptación:**

- [ ] precio 3→4 ⇒ 1 cambio PRICE_CHANGED con previous/new correctos
- [ ] mismo snapshot dos veces ⇒ 0 cambios
- [ ] precio desconocido → 4 ⇒ 1 cambio con previous = "**unknown**"
      **Verificación:** `npm run test:unit -- change-detector`
      **Fuera de alcance:** UI, notificaciones, snapshots históricos múltiples
      **Evidencia:** (pegar salida del comando + URL del run de CI)
```

### 0.3 Definición de terminado (DoD) global

Una tarea está terminada cuando, y solo cuando:

1. El criterio de aceptación está cubierto por un test que falla antes y pasa después.
2. `npm run verify` pasa local.
3. El PR tiene CI verde (todos los checks requeridos).
4. No hay `TODO` nuevo sin issue/tarea asociada.
5. Si tocó datos o contrato público: se actualizó el doc correspondiente en el mismo PR.

### 0.4 Comandos canónicos

```bash
npm ci                 # install reproducible
npm run format:check   # prettier --check
npm run lint           # eslint
npm run typecheck      # tsc --noEmit
npm run test:unit      # vitest run
npm run test:int       # vitest run --config vitest.integration.ts
npm run test:e2e       # playwright test
npm run db:generate    # drizzle-kit generate
npm run db:migrate     # drizzle-kit migrate (local)
npm run build          # next build
npm run verify         # format + lint + typecheck + unit + build
```

`npm run verify` es el atajo local. CI corre más cosas (ver `GITHUB_CI_QUALITY_GATES.md`).

---

## 1. Mapa de fases

```
F0 arquitectura y esqueleto
 └─> F1 datos (schema, migraciones, retención)
      └─> F2 recolección (adaptadores reales)
           └─> F3 change detection
                ├─> F4 dashboard y UI
                ├─> F5 model tracker
                └─> F6 release tracker
                     └─> F7 email y resúmenes
                          └─> F8 automatización (GH Actions)
                               └─> F9 intelligence engine
                                    └─> F10 seguridad, SEO, performance
                                          └─> F11 secciones pendientes (fuentes → historial → ajustes)
```

F4, F5 y F6 pueden ir en cualquier orden después de F3. F7 requiere F5 o F6 con datos reales. F9 requiere F7 (necesita resúmenes que mejorar).

---

## Fase 0 — Arquitectura y esqueleto

**Objetivo:** repo que instala, compila, testea y se deploya vacío. Nada de producto todavía.

| ID    | Tarea                                                              | Archivos                                                                       | Aceptación                                                                                                                         |
| ----- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| F0-01 | Inicializar Next.js (App Router, TS, Tailwind) + ESLint + Prettier | `package.json`, `next.config.ts`, `tsconfig.json`, `.eslintrc*`, `.prettierrc` | `npm run build` OK; `tsc --noEmit` OK; `lint` 0 errores                                                                            |
| F0-02 | `tsconfig` estricto + alias `@/*`                                  | `tsconfig.json`                                                                | `strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: true`; build OK                                     |
| F0-03 | shadcn/ui + Lucide + Motion                                        | `components.json`, `src/components/ui/*`, `globals.css`                        | Un botón y un card renderizan; build OK                                                                                            |
| F0-04 | Vitest + Testing Library + setup                                   | `vitest.config.ts`, `tests/setup.ts`                                           | Un test trivial pasa; `test:unit` OK                                                                                               |
| F0-05 | Playwright + primer e2e trivial                                    | `playwright.config.ts`, `tests/e2e/home.spec.ts`                               | `test:e2e` pasa contra `next build && next start`                                                                                  |
| F0-06 | Drizzle + libSQL + config                                          | `drizzle.config.ts`, `src/lib/db/client.ts`                                    | ver F1-01 (se hace junto)                                                                                                          |
| F0-07 | `.env.example` + validación de entorno con Zod                     | `.env.example`, `src/config/env.ts`                                            | Arranca sin secretos opcionales; falla con mensaje claro si falta uno requerido; el módulo no se importa desde componentes cliente |
| F0-08 | `next.config.ts` con headers de seguridad                          | `next.config.ts`                                                               | CSP/HSTS/XCTO/Referrer/Permissions presentes en respuesta (`curl -I`)                                                              |
| F0-09 | Estructura de carpetas vacía + `docs/`                             | `src/**`, `docs/**`                                                            | Existe la estructura de §14 del SDD; sin archivos basura                                                                           |
| F0-10 | `README.md` con setup local                                        | `README.md`                                                                    | Un tercero (o vos en 3 meses) levanta el proyecto siguiendo el README sin preguntar nada                                           |
| F0-11 | CI mínimo verde                                                    | `.github/workflows/ci.yml`                                                     | Workflow corre install/lint/typecheck/unit/build en un PR de prueba                                                                |
| F0-12 | Skills y agentes de OpenCode                                       | `.opencode/**`, `opencode.jsonc`                                               | `/reload` los lista; `release-reviewer` no puede editar (verificar con un pedido de edición)                                       |
| F0-13 | Lint de fronteras de capas                                         | `eslint.config.*` (`no-restricted-imports`)                                    | `core` no puede importar `app/*`, `components/*`, `next/*`; el lint lo impide y hay test de que falla                              |

**Gate F0**

```bash
npm ci && npm run verify && npm run test:e2e && npm run build
curl -sI http://localhost:3000 | grep -i "content-security-policy"
```

✅ Requisitos: los 5 comandos verdes, headers presentes, CI verde en el PR, `/reload` lista las skills.

🚫 Prohibido en F0: agregar features, crear tablas de producto, instalar librerías que no estén en el stack.

---

## Fase 1 — Fundamentos de datos

**Objetivo:** el esquema existe, migra, y la retención borra lo que debe borrar sin romper integridad.

### 1.1 Esquema (fuente de verdad: `src/lib/db/schema.ts`)

| Tabla           | Columnas clave                                                                                                                                                                                                          | Notas                                                                      |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `platforms`     | `id` pk, `name`, `kind`, `homepage_url`                                                                                                                                                                                 | catálogo estable                                                           |
| `sources`       | `id` pk (slug), `platform_id` fk, `kind`, `url`, `interval_minutes`, `enabled`, `etag`, `last_modified`, `last_success_at`, `last_status`, `config` json                                                                | `kind ∈ github_release, rss, html, model_catalog, pricing`                 |
| `entities`      | `id` pk, `platform_id` fk, `source_id` fk, `entity_type`, `external_key`, `canonical_url`, `first_seen_at`, `last_seen_at`, `state`                                                                                     | `unique(platform_id, entity_type, external_key)`                           |
| `snapshots`     | `id` pk, `entity_id` fk, `captured_at`, `content_hash`, `payload` json, `source_url`, `http_status`                                                                                                                     | índice `(entity_id, captured_at desc)`                                     |
| `changes`       | `id` pk, `entity_id` fk, `snapshot_id` fk, `previous_snapshot_id` fk null, `change_type`, `severity`, `confidence`, `detected_at`, `summary`, `changed_fields` json, `evidence_url`, `dedupe_key` unique, `pinned` bool | índice `(detected_at desc)`, `(entity_id)`                                 |
| `models`        | `id` pk, `entity_id` fk unique, `name`, `provider`, `input_price`, `output_price`, `context_window`, `capabilities` json, `free_state`, `availability`, `first_seen_at`, `last_updated_at`                              | precios como texto + `numeric` auxiliar, nunca `float` para dinero         |
| `promotions`    | `id` pk, `entity_id` fk, `status`, `starts_at`, `ends_at`, `conditions`, `source_url`                                                                                                                                   | `status` enum del SDD                                                      |
| `releases`      | `id` pk, `entity_id` fk, `version`, `channel`, `published_at`, `notes_url`, `highlights` json                                                                                                                           | `channel ∈ desktop, cli, tui, sdk, api`                                    |
| `runs`          | `id` pk, `job`, `slot_key` unique, `started_at`, `finished_at`, `status`, `items_fetched`, `changes_detected`, `error_code`, `error_message`                                                                            | `slot_key = floor(epoch_ms / interval_ms)`; índice único `(job, slot_key)` |
| `settings`      | `key` pk, `value` json, `updated_at`                                                                                                                                                                                    | sin secretos                                                               |
| `notifications` | `id` pk, `channel`, `period_start`, `period_end`, `status`, `sent_at`, `item_count`, `provider_message_id`, `error_code`                                                                                                | `unique(channel, period_start)`                                            |

**Reglas de tipos:** fechas en ISO-8601 UTC (`text` o `integer` epoch ms, elegir una y no mezclar); dinero como `text` normalizado (`"3.00"`) + moneda; estados como `text` con `check` o enum Zod en el borde.

| ID    | Tarea                                                                    | Aceptación                                                                                                 |
| ----- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| F1-01 | `client.ts` con libSQL (archivo local en dev, remoto en prod) + `env.ts` | `npm run db:migrate` crea el archivo local; la app lee una tabla                                           |
| F1-02 | `schema.ts` completo + `db:generate`                                     | Migración generada y commiteada; `db:migrate` limpio desde cero                                            |
| F1-03 | Test de migración desde cero                                             | Base vacía → migrar → todas las tablas y FKs existen (consulta a `sqlite_master`)                          |
| F1-04 | `sources` + `platforms` seed                                             | Seed idempotente (correr 2 veces = mismos registros)                                                       |
| F1-05 | `SourceManager` (CRUD con Zod)                                           | Crear/editar/deshabilitar fuente; URL inválida rechazada; esquema valida `kind`                            |
| F1-06 | `AdapterRegistry`                                                        | Registrar adaptador por `kind`; duplicado lanza error explícito; `get()` desconocido devuelve error tipado |
| F1-07 | Política de retención                                                    | 15/30 días; calcula corte correctamente con TZ `America/Argentina/Cordoba`                                 |
| F1-08 | Cleanup transaccional                                                    | Borra en orden de FKs; respeta `pinned`; registra conteos en `runs`; rollback si falla                     |
| F1-09 | Tests de retención                                                       | Dato de 31 días se borra, de 29 no; pinned sobrevive; error de DB aborta (no borra parcial)                |
| F1-10 | Repositorios de lectura                                                  | Funciones tipadas por caso de uso (`listRecentChanges`, `getModel`, ...), sin SQL suelto en componentes    |

**Gate F1**

```bash
npm run test:int          # migración + CRUD + retención sobre libSQL en archivo temporal
npm run test:unit -- retention
```

✅ Base creada desde cero, retención correcta, tests de integración verdes, proyección de filas/mes anotada en el PR (ADR-002).

---

## Fase 2 — Recolección

**Objetivo:** datos reales, verificables, con procedencia. Sin interpretación todavía.

### 2.1 Cliente HTTP del core (F2-01, antes de cualquier adaptador)

`src/lib/collectors/http.ts` debe imponer: allowlist de dominios por fuente, bloqueo de IP privadas/link-local/loopback (resolver DNS y validar la IP, no solo el hostname), sin seguir redirecciones fuera de la allowlist, `timeoutMs` 10 s, `maxBytes` 2 MB, `User-Agent` identificable, y devolver `{ status, headers, body, url }` sin lanzar por 4xx/5xx (el adaptador decide).

### 2.2 Fuentes del MVP (verificadas una por una antes de codificar)

| ID    | Fuente                                  | Mecanismo                                   | Verificación previa                                  |
| ----- | --------------------------------------- | ------------------------------------------- | ---------------------------------------------------- |
| F2-03 | OpenCode releases                       | GitHub API `/repos/<org>/<repo>/releases`   | `curl` con token devuelve JSON con `tag_name`        |
| F2-04 | OpenCode changelog                      | RSS o HTML estable                          | `curl` + `grep` del token esperado                   |
| F2-05 | OpenCode Zen                            | catálogo de modelos/precios                 | gate §5.2: si es JS-only, se documenta y se posterga |
| F2-06 | OpenRouter modelos                      | `GET /api/v1/models` (JSON público)         | `curl` devuelve `data[].pricing`                     |
| F2-07 | Ollama                                  | releases GitHub / RSS                       | JSON con `tag_name`                                  |
| F2-08 | Cursor / Windsurf / Claude Code / Codex | changelog RSS/HTML **solo si pasa el gate** | `curl` + `grep`                                      |

Regla: **una fuente por PR**. Un PR con 4 adaptadores nuevos es irrevisable.

| ID    | Tarea                               | Aceptación                                                                                                                                         |
| ----- | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| F2-01 | Cliente HTTP + SSRF guard           | Tests: `127.0.0.1`, `10.0.0.1`, `169.254.169.254`, redirección a IP privada, host fuera de allowlist ⇒ todos rechazados; body > `maxBytes` cortado |
| F2-02 | `base-adapter` + normalizador común | Dos adaptadores distintos producen el mismo `NormalizedDocument` para campos equivalentes                                                          |
| F2-03 | GitHub releases adapter             | Fixture real commiteado (JSON); parseo determinista; `normalize` estable (mismo input = mismo hash)                                                |
| F2-04 | RSS/Atom adapter                    | Fixture con 2 ítems; fechas normalizadas a UTC; ítem sin fecha no rompe                                                                            |
| F2-05 | HTML adapter genérico               | Solo con selectores declarativos por fuente; nunca "extraer todo el texto"                                                                         |
| F2-06 | Registro de fuentes seed reales     | `sources` con las que pasaron el gate; el resto documentado como pendiente                                                                         |
| F2-07 | Persistencia de snapshots           | Corrida real guarda `entities` + `snapshots`; segunda corrida no duplica entidades                                                                 |
| F2-08 | Registro de ejecución               | `runs` con `items_fetched`, estado, duración; error de red ⇒ `status='error'` con código, no excepción sin registrar                               |

**Gate F2**

```bash
npm run collect -- --source opencode-releases   # o el endpoint equivalente local
npm run db:inspect -- --snapshots 5             # script de inspección, no SQL a mano
```

✅ Al menos **3 fuentes reales** con snapshots verificables y URL de evidencia; misma corrida dos veces no duplica; fallo de red registrado y recuperable.

🚫 Prohibido: scraping sin allowlist, parsear HTML con regex frágil sin fixture, adaptadores que dependan de un navegador.

---

## Fase 3 — Change Detection

| ID    | Tarea                          | Aceptación                                                                                                |
| ----- | ------------------------------ | --------------------------------------------------------------------------------------------------------- |
| F3-01 | Canonicalización + hash        | Mismo payload con claves en distinto orden ⇒ mismo hash; campos volátiles (timestamps de fetch) excluidos |
| F3-02 | Diff por campo tipado          | Detecta cambio de precio, límite, disponibilidad, versión                                                 |
| F3-03 | Clasificación de `change_type` | Cada tipo del SDD tiene al menos un test; tipo no reconocido ⇒ `UPDATED` con `changed_fields`             |
| F3-04 | Centinelas                     | `unknown → 4` produce `PRICE_CHANGED` con `previous="__unknown__"`, **no** `previous=0`                   |
| F3-05 | Deduplicación                  | Reprocesar el mismo snapshot ⇒ 0 cambios nuevos (índice único probado)                                    |
| F3-06 | Serie histórica                | Cambio encadenado A→B→C conserva `previous_snapshot_id` correcto en cada paso                             |
| F3-07 | Severidad base por regla       | `SECURITY_ADVISORY` ⇒ `critical/high`; `VERSION_RELEASED` ⇒ `info/medium`; tabla de reglas testeada       |
| F3-08 | Evidencia por cambio           | Todo cambio tiene `evidence_url` + hash del snapshot de origen                                            |

**Gate F3**

```bash
npm run test:unit -- change-detector
npm run test:int -- change-flow   # snapshot→diff→persistencia→relectura
```

✅ Secuencia de 4 snapshots produce exactamente los cambios esperados (fixture con resultado esperado escrito a mano, no generado por el código).

---

## Fase 4 — Dashboard y UI

**Objetivo:** interfaz editorial, con estados completos y accesible. Sin datos inventados: si no hay datos, se dice.

| ID    | Tarea                                       | Aceptación                                                                                                |
| ----- | ------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| F4-01 | Tokens de tema (variables CSS) + 5 paletas  | Cero colores literales en componentes (regla de lint o test de grep en CI); cambio de paleta sin recargar |
| F4-02 | Layout + navegación + responsive            | 375 px, 768 px, 1280 px sin overflow horizontal; navegación por teclado completa                          |
| F4-03 | Primitivas de estado (skeleton/empty/error) | Cada vista las usa; el empty explica qué falta y qué hacer                                                |
| F4-04 | Feed con filtros                            | Filtro por plataforma, tipo, severidad, rango de fechas; estado en URL (compartible/recargable)           |
| F4-05 | Detalle de cambio                           | Muestra hecho / interpretación / hipótesis separados y el link a la fuente                                |
| F4-06 | Motion                                      | Aparecer listas ≤20 ítems, drawers, transiciones; `prefers-reduced-motion` desactiva todo                 |
| F4-07 | Accesibilidad                               | axe sin violaciones serias/críticas en las 4 vistas principales; foco visible; `aria-live` en filtros     |
| F4-08 | Gráficos (Recharts)                         | Sin datos ⇒ estado vacío, no un gráfico en cero; tooltip accesible por teclado                            |

**Gate F4**

```bash
npm run test:e2e -- tests/e2e/feed.spec.ts tests/e2e/theme.spec.ts
npx axe http://localhost:3000/feed    # o test Playwright con axe-core
```

✅ E2E de filtros y temas verde; 0 violaciones axe serias; 3 breakpoints sin scroll horizontal.

---

## Fase 5 — Model Tracker

| ID    | Tarea                               | Aceptación                                                                                               |
| ----- | ----------------------------------- | -------------------------------------------------------------------------------------------------------- |
| F5-01 | Proyección `models` desde snapshots | OpenRouter: modelos con precio y contexto; campos faltantes = `__not_reported__`                         |
| F5-02 | Vista de modelos + filtros          | Filtrar gratuitos, por proveedor, por contexto mínimo                                                    |
| F5-03 | Historial por modelo                | Serie de precios/límites con fechas; "sin historial" explícito si hay un solo snapshot                   |
| F5-04 | Promociones                         | `active` solo si la fuente declara fechas; si no, `unknown` y la UI lo dice                              |
| F5-05 | Comparador                          | Dos modelos lado a lado, con la fuente de cada dato                                                      |
| F5-06 | Detección de retiro                 | Modelo que desaparece del catálogo 2 corridas seguidas ⇒ `REMOVED` (1 corrida = "posible", no se afirma) |

**Gate F5:** un modelo gratuito real de OpenRouter aparece en la vista, con precio, fuente y fecha de detección. Retirar un modelo del fixture genera `REMOVED` en el test.

---

## Fase 6 — Release Tracker

| ID    | Tarea                 | Aceptación                                                               |
| ----- | --------------------- | ------------------------------------------------------------------------ |
| F6-01 | Proyección `releases` | Versión, canal, fecha, link a notas                                      |
| F6-02 | Vista Desktop         | Agrupada por plataforma, orden cronológico inverso                       |
| F6-03 | Diff entre versiones  | Muestra qué cambió respecto de la anterior, con fallback si no hay notas |
| F6-04 | Búsqueda              | Por versión y por texto de notas; sin distinguir mayúsculas              |

**Gate F6:** dos releases reales de OpenCode en la vista, con fechas correctas y link funcionando.

---

## Fase 7 — Email y resúmenes

| ID    | Tarea                                  | Aceptación                                                                                 |
| ----- | -------------------------------------- | ------------------------------------------------------------------------------------------ |
| F7-01 | `EmailTransport` + implementación SMTP | Interfaz con `send({to, subject, html, text})`; implementación real detrás de flag         |
| F7-02 | Plantilla HTML + texto plano           | Email se ve bien en Gmail web y mobile; sin CSS externo; versión texto presente            |
| F7-03 | Selección de ítems del resumen         | Respeta severidad mínima, categorías, plataformas, máximo de ítems y período en TZ Córdoba |
| F7-04 | Deduplicación de resumen               | Un ítem no aparece dos veces; un período no se envía dos veces (índice único probado)      |
| F7-05 | Registro de entregas                   | `notifications` con estado, `message_id`, error code; reintento con backoff ≤3             |
| F7-06 | Settings de notificación               | Frecuencia, destinatario, filtros; validación Zod; guardado persistente                    |
| F7-07 | Preview del resumen                    | Botón "enviarme una prueba" con el contenido real del período                              |

**Gate F7:** un email real llega a la bandeja, con ítems reales y links funcionando. Segundo disparo del mismo período **no** envía.

🚫 Prohibido: OAuth de Gmail en el MVP (ADR-004), credenciales SMTP en el cliente, enviar sin registro.

---

## Fase 8 — Automatización

| ID    | Tarea                                | Aceptación                                                                                  |
| ----- | ------------------------------------ | ------------------------------------------------------------------------------------------- |
| F8-01 | `POST /api/cron/collect` con secreto | Sin header ⇒ 401; header inválido ⇒ 401; válido ⇒ 200 con resumen de corrida                |
| F8-02 | Lock + idempotencia por slot         | Dos invocaciones simultáneas ⇒ una procesa, la otra devuelve `duplicate` sin duplicar datos |
| F8-03 | `workflow_dispatch` manual           | Se puede disparar a mano desde GitHub sin tocar secretos                                    |
| F8-04 | Workflow de recolección              | `schedule` cada 30 min, `concurrency`, `timeout-minutes`, reintento con backoff             |
| F8-05 | Vercel Cron de mantenimiento         | Diario: retención + reconciliación + resumen pendiente; protegido con `CRON_SECRET`         |
| F8-06 | Reconciliación                       | Detecta `last_success_at` viejo y avisa; no depende de que el cron haya corrido             |
| F8-07 | Medición de duración                 | Duración real por corrida registrada y visible; decisión de intervalo documentada (ADR-003) |

**Gate F8:** 3 ejecuciones programadas reales exitosas, lock probado con dos disparos simultáneos, duración media < 60 s, presupuesto de minutos verificado en la cuenta de GitHub.

---

## Fase 9 — Intelligence Engine

| ID    | Tarea                              | Aceptación                                                                                        |
| ----- | ---------------------------------- | ------------------------------------------------------------------------------------------------- |
| F9-01 | Reglas v1 versionadas              | Cada regla: id, condición, severidad, explicación, test propio                                    |
| F9-02 | `matched_rule` persistido          | La UI puede explicar por qué se clasificó así                                                     |
| F9-03 | Hecho / interpretación / hipótesis | Campos separados en schema y UI; un hecho sin `evidence_url` es rechazado                         |
| F9-04 | `confidence` determinista          | Derivada de la fuente (oficial vs. comunidad) y de la completitud del dato, no "a ojo"            |
| F9-05 | LLM local opcional                 | Sin `LOCAL_LLM_URL` no hay intento de red; con URL inválida cae a reglas; salida validada por Zod |
| F9-06 | Prompt-injection guard             | Contenido externo delimitado y declarado como dato; test con texto que intenta dar órdenes        |

**Gate F9:** 20 cambios reales clasificados; revisión manual de 10 al azar con coincidencia ≥8/10; ningún cambio sin evidencia.

---

## Fase 10 — Seguridad, SEO y performance

| ID     | Tarea                      | Aceptación                                                                                                           |
| ------ | -------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| F10-01 | Login admin                | Cookie firmada, TTL, rate limit, comparación en tiempo constante; test de 5 intentos fallidos                        |
| F10-02 | Endpoints admin protegidos | Sin sesión ⇒ 401/403; mutaciones con verificación de `Origin`                                                        |
| F10-03 | Auditoría de secretos      | Grep de patrones en repo y en bundle cliente; 0 hallazgos; `.env` ignorado                                           |
| F10-04 | SSRF/XSS suite             | Tests de F2-01 + sanitización de HTML externo                                                                        |
| F10-05 | Metadata y SEO             | Títulos únicos, canonical, OG, sitemap, robots; admin con `noindex`                                                  |
| F10-06 | Performance                | Lighthouse ≥90 perf, ≥95 a11y/SEO/best-practices; bundle inicial bajo presupuesto acordado (anotar el número medido) |
| F10-07 | Dependabot + CodeQL        | Configurados y corriendo; 0 vulns altas/críticas                                                                     |
| F10-08 | Backup y restauración      | Export/restore probado una vez, documentado, con fecha                                                               |
| F10-09 | Runbook                    | Qué hacer si: cron falla, token caduca, DB no responde, se pierde la contraseña                                      |
| F10-10 | Actions fijadas a SHA      | Todos los `uses:` con SHA + comentario de versión                                                                    |

**Gate F10:** checklist de producción completo (ver `GITHUB_CI_QUALITY_GATES.md` §7), Lighthouse en CI, runbook escrito, restore probado.

---

## Fase 11 — Secciones pendientes (Fuentes, Historial, Ajustes)

Los placeholders de `/history`, `/sources` y `/settings` (creados post-F10, con `noindex` y fuera de `PAGE_SEO`/sitemap) dejan de ser «En construcción» en esta fase. Es fase **post-MVP**: no bloquea el corte del MVP ni el uso actual. Orden obligatorio **Fuentes → Historial → Ajustes**: va de menor a mayor riesgo (dato ya cargado y solo lectura → lectura con detalle nuevo → escritura con sesión admin).

Reglas de la fase:

- Un PR por tarjeta, merge por squash con CI verde (anti-patrón 3: nada de mezclar tarjetas).
- Reutilizar repositorios y componentes existentes antes de crear nuevos; si falta un repo, se crea solo el mínimo para la tarjeta.
- Estados vacío/error siguiendo el patrón de las secciones actuales (`EmptyState`/`ErrorState`/`Skeleton`); un error de DB nunca se muestra como lista vacía (anti-patrón 6).
- Al indexar una sección pública (`sources`, `history`), agregarla a `PAGE_SEO` en `src/seo.ts` (alimenta metadata y sitemap) y sacar el `noindex` del placeholder. `settings` queda siempre `noindex`, fuera de `PAGE_SEO`.
- Cada tarjeta cierra con gates locales + CI (quality + e2e) y actualización de `docs/STATUS.md` si el formato de la fase lo exige.

### Fuentes — transparencia de origen (`/sources`)

Datos ya existentes, sin cambio de schema: tabla `sources` (`kind`, `url`, `intervalMinutes`, `enabled`, `lastSuccessAt`, `lastStatus`, `platformId`) y tabla `runs` (`job`, `slotKey`, `startedAt`, `finishedAt`, `status`, `itemsFetched`, `changesDetected`, `errorCode`, `errorMessage`). Hoy no hay ningún repositorio que las exponga para UI.

| ID     | Tarea                              | Aceptación                                                                                                                                                                        |
| ------ | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F11-01 | Repositorios de fuentes y corridas | `listSources` (con plataforma) y última corrida por fuente/jobs recientes en `repositories.ts`; test unitario con DB en memoria                                                   |
| F11-02 | Página real de Fuentes             | Reemplaza el placeholder: tabla/lista de fuentes (nombre, tipo, URL, intervalo, activa), último estado y última corrida con fecha relativa; estado de error visible, nunca oculto |
| F11-03 | SEO de Fuentes                     | Entrada en `PAGE_SEO`, metadata vía `pageMetadata`, sitemap incluye `/sources`; e2e verifica título y contenido principal                                                         |

### Historial — línea de tiempo por entidad (`/history`)

Base reutilizable: `getEntity`/`getEntityByKey`, `listEntitySnapshots` (del más viejo al más nuevo), `getChange`/`getChangeDetail`. `searchChanges` filtra por plataforma/tipo/severidad/rango, pero **no por entidad**: ese filtro es parte de esta fase, no se asume existente.

| ID     | Tarea                                | Aceptación                                                                                                                                                                                                             |
| ------ | ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F11-04 | Repositorio de historial por entidad | Filtro por `entityId` en cambios (extender `ChangeFilters` o repo nuevo) + búsqueda/listado de entidades por tipo, plataforma y texto, paginado; tests unitarios                                                       |
| F11-05 | Página real de Historial             | Reemplaza el placeholder: buscador de entidades → línea de tiempo cronológica de cambios (tipo, severidad, fecha) con link al detalle existente del cambio; snapshots resumidos (qué cambió), nunca payload JSON crudo |
| F11-06 | SEO de Historial                     | Entrada en `PAGE_SEO` y sitemap para el listado; detalle por entidad con metadata propia; e2e cubre búsqueda sin resultados y entidad sin cambios                                                                      |

### Ajustes — preferencias del radar (`/settings`, solo admin)

Lo más grande y lo último. Ya existe en backend: `POST /api/admin/login`, `/logout`, `GET /api/admin/session` (F10-01/02) y tabla `settings` (`key` PK, `value` JSON, `updatedAt`) en el schema. Falta **todo** lo demás: UI de login, repositorio, claves permitidas y un invocador de `runRetention` (`src/lib/retention/cleanup.ts`, implementada y testeada, hoy sin caller en ningún lado).

| ID     | Tarea                              | Aceptación                                                                                                                                                                                                   |
| ------ | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| F11-07 | UI de login admin                  | Página de login (form → `POST /api/admin/login` existente) con manejo de 401 y 429 (`Retry-After`); redirige a `/settings` al entrar; test e2e del flujo inválido                                            |
| F11-08 | Repositorio y claves de `settings` | `getSetting`/`setSetting` con allowlist cerrada de claves validada con Zod (p. ej. días de retención); valor ausente ⇒ default explícito, nunca error silencioso                                             |
| F11-09 | Mutaciones protegidas              | Editar ajustes exige sesión admin + verificación de `Origin` (patrón F10-02); sin sesión ⇒ 401/403; escritura registrada con `updatedAt`                                                                     |
| F11-10 | Cableado de retención              | `runRetention` invocada desde script/workflow programado (no desde Vercel), con días leídos de `settings`; corrida visible en `runs`; cierra el ítem de retención del checklist de producción (Gate F10 §10) |
| F11-11 | Página real de Ajustes             | Reemplaza el placeholder: muestra sesión activa, edita solo claves de la allowlist, botón de logout; sigue `noindex` y fuera de `PAGE_SEO`/sitemap; e2e verifica bloqueo sin sesión                          |

**Gate F11:** las tres rutas sin placeholders ni 404; `/sources` e `/history` en sitemap; `/settings` inalcanzable sin sesión y siempre `noindex`; retención corriendo por schedule con evidencia en `runs`; `runRetention` ya no es código huérfano.

---

## 2. Corte del MVP

Se declara MVP cuando están verdes: F0, F1, F2 (3 fuentes), F3, F4, F5, F7, F8. F6 puede entrar en el MVP si hay tiempo; F9 y F10-06/07 son obligatorios antes de considerar el producto "en uso", no necesariamente antes de la primera demo.

---

## 3. Riesgos y disparadores

| Riesgo                        | Señal temprana                                     | Acción                                                          |
| ----------------------------- | -------------------------------------------------- | --------------------------------------------------------------- |
| Fuente JS-only                | `curl` no trae el dato                             | Postergar fuente, documentar; no agregar headless               |
| Presupuesto de Actions        | corridas > 60 s                                    | Bajar frecuencia o recortar fuentes, no subir el timeout        |
| Turso fuera de cuota          | escrituras fallan                                  | Agrupar escrituras por corrida; evaluar Postgres                |
| Rate limit de GitHub API      | 403 con `X-RateLimit-Remaining: 0`                 | Token con más scope o intervalo mayor; nunca reintentar en loop |
| HTML cambia y rompe el parser | `items_fetched = 0` dos corridas seguidas          | Falla explícita + alerta; nunca "0 ítems = todo bien"           |
| Email marcado como spam       | rebotes o no llega                                 | Revisar remitente, SPF del dominio; App Password no afecta      |
| Agente "arregla" un test      | diff toca test y código a la vez sin justificación | El PR se rechaza; test y código se revisan juntos               |

## 4. Anti-patrones prohibidos

1. Deshabilitar un test, un check o una regla de lint para llegar a verde.
2. Declarar terminado sin ejecutar el comando de verificación.
3. Implementar dos fases en un PR.
4. Agregar una dependencia sin justificación escrita (qué reemplaza, peso, licencia).
5. Guardar secretos en fixtures, ejemplos o logs.
6. Interpretar un error de DB como lista vacía.
7. Asumir un dato ausente como `0`, `free` o `unlimited`.
8. Ampliar el alcance porque "ya que estaba".
