# DevPulse — Software Design Document

**Versión:** 1.2
**Estado:** Arquitectura cerrada. Cambios v1.2 en §24.
**Tipo:** Monolito modular · serverless · sin proceso permanente
**Despliegue:** Vercel Hobby + GitHub Actions
**Persistencia:** Turso / libSQL (Drizzle ORM)
**Usuarios:** un administrador. Sin registro, sin login público.
**Costo objetivo:** cero obligatorio
**Idioma del producto:** español (es-AR). Código y nombres técnicos en inglés.

Documentos ejecutables que acompañan este SDD:

- `IMPLEMENTATION_PLAN.md` — qué construir, en qué orden, con qué evidencia.
- `OPENCODE_AGENT_SETUP.md` — agentes, skills, permisos y loops controlados.
- `GITHUB_CI_QUALITY_GATES.md` — workflows, métricas y bloqueo del roadmap.
- `DECISIONS.md` — ADRs con la verificación que sostiene cada decisión.

---

## 1. Visión

DevPulse es una plataforma personal de inteligencia sobre el ecosistema de herramientas de desarrollo con IA. No es un agregador de noticias: detecta **qué cambió**, compara contra el estado anterior, conserva evidencia y explica el impacto.

Cubre: modelos nuevos, gratuitos, promociones, retiros, cambios de precio o límites, funcionalidades, apps desktop, CLI/SDK, proveedores nuevos, performance, vulnerabilidades, correcciones y anuncios oficiales o comunitarios.

### 1.1 Principios

1. Información verificable, con fuente original enlazada.
2. Historial de estados, no solo de publicaciones.
3. Detección de cambios silenciosos (precio, límite, disponibilidad).
4. Hecho ≠ interpretación ≠ hipótesis, siempre separados.
5. Notificaciones no intrusivas y agrupadas.
6. Seguridad por defecto, sin cuentas.
7. Cero dependencias comerciales obligatorias.
8. Simplicidad de infraestructura; complejidad solo en detección y trazabilidad.

---

## 2. Alcance de plataformas

**Prioridad 1 (MVP):** OpenCode (releases, Desktop, CLI, TUI, SDK), OpenCode Zen (modelos, precios, límites, promociones), Claude Code, Codex, Cursor, Windsurf, Ollama, OpenRouter.

**Expansión (adaptadores independientes):** Aider, Cline, Roo Code, Continue, Zed AI, GitHub Copilot, Anthropic API, OpenAI API, Google AI, proveedores nuevos.

Regla: cada plataforma entra por un adaptador registrado, nunca por `if` dentro del motor.

---

## 3. Arquitectura

### 3.1 Monolito modular

Una sola app Next.js (App Router). Sin FastAPI, sin microservicios, sin workers permanentes, sin colas.

```
APP        dashboard · feed · models · promotions · releases · investigations
           analytics · history · sources · settings · admin
CORE       collector engine · adapter registry · normalizer · change detector
           classifier · intelligence engine · retention manager
SERVICES   notification (email) · summary generator · source manager · scheduler glue
DATA       drizzle schema · migrations · snapshots · run log
INTEGRATIONS  github · rss · html pages · model catalogs · smtp · optional llm
```

Dependencias permitidas: `app → services → core → data`. Nunca al revés. `core` no importa React, ni `next/*`, ni nada de `app/`.

### 3.2 Stack

| Área       | Tecnología                                  |
| ---------- | ------------------------------------------- |
| Framework  | Next.js (App Router)                        |
| Lenguaje   | TypeScript `strict`                         |
| UI         | Tailwind CSS + shadcn/ui + Lucide           |
| Animación  | Motion                                      |
| Gráficos   | Recharts                                    |
| Validación | Zod                                         |
| DB         | Turso / libSQL                              |
| ORM        | Drizzle ORM + drizzle-kit (dialect `turso`) |
| Email      | SMTP de Gmail con App Password (ver §24.2)  |
| Tests      | Vitest + Testing Library + Playwright       |
| CI/CD      | GitHub Actions                              |
| Hosting    | Vercel Hobby                                |

Sin librerías que dupliquen función. Cada dependencia nueva requiere justificación en el PR (qué reemplaza, qué costo tiene).

### 3.3 Restricciones del runtime serverless

- Las funciones no sobreviven entre invocaciones: **nada de estado en memoria** (locks, contadores, caché de proceso).
- Todo trabajo es idempotente y reconciliable; cada ejecución reprocesa lo pendiente desde el último éxito.
- Sin acceso a disco persistente: nada escribe archivos en producción.
- `runtime = 'nodejs'` explícito en los route handlers que usan DB o SMTP.
- Tiempo máximo por función acotado; si una recolección no entra, se parte por fuente, no se sube el timeout.

---

## 4. Persistencia y retención

### 4.1 Fuente de verdad

Turso (libSQL remoto) en producción; archivo SQLite local en desarrollo. Mismas migraciones (`drizzle-kit`). Credenciales solo server-side.

### 4.2 Retención configurable

`HISTORY_RETENTION_DAYS` ∈ {15, 30}, seleccionable en Settings.

Se elimina al vencer: `changes`, `snapshots`, documentos crudos, `runs` operativos, evidencias ya no necesarias.

Se conserva: configuración no sensible, catálogo de fuentes, proyecciones vigentes (`models`, `releases`, `promotions`) y los cambios marcados `pinned = true`.

### 4.3 Política de integridad

- No borrar antes de que expire la retención.
- Borrado en transacción, en orden de FKs, con conteo previo y posterior registrado en `runs`.
- **Un error de base de datos nunca se interpreta como "no hay datos"**: se aborta la corrida con `status = 'error'`.
- Migraciones nunca destructivas sin respaldo verificado.

---

## 5. Recolección

### 5.1 Interfaz de adaptador

```ts
export interface SourceAdapter {
  id: string;
  validate(): Promise<boolean>;
  fetch(ctx: FetchContext): Promise<RawDocument[]>;
  normalize(doc: RawDocument): Promise<NormalizedDocument>;
}
```

`FetchContext` incluye `allowlist`, `timeoutMs`, `maxBytes`, `userAgent`, `now`. El adaptador **no** hace HTTP directo: usa el cliente HTTP del core, que aplica SSRF guard, límite de tamaño, timeout y validación de redirecciones.

### 5.2 Orden de preferencia de fuentes

1. API oficial con respuesta estructurada.
2. RSS / Atom.
3. Changelog o HTML estable.
4. Página pública con HTML semántico.
5. Fuente comunitaria autorizada.

Prohibido scraping indiscriminado.

**Gate de fuente (obligatorio antes de escribir el adaptador):**

```bash
curl -sS -A "DevPulse/1.0" --max-time 10 "$URL" | grep -c "$TOKEN_ESPERADO"
```

Si el dato solo aparece con JavaScript, la fuente **no entra al MVP**: se documenta como pendiente con navegador headless, que no se agrega por ahora.

### 5.3 Frecuencia

| Fuente                                  | Intervalo |
| --------------------------------------- | --------- |
| GitHub Releases / changelog / catálogos | 15–30 min |
| Precios y límites                       | 30 min    |
| Documentación                           | 60 min    |
| Comunidad                               | 60 min    |

La frecuencia es dato de `sources.interval_minutes`, no constante en código.

### 5.4 Scheduler

- **GitHub Actions**: dispara `POST /api/cron/collect` cada 30 min (intervalo inicial; ver ADR-003 por el presupuesto de minutos).
- **Vercel Cron**: una sola ejecución diaria para mantenimiento (retención, reconciliación, resumen pendiente).
- **Manual**: botón "Actualizar ahora" en el dashboard, con el mismo endpoint y el mismo secreto.

Controles obligatorios: lock de ejecución, idempotencia por slot, reintentos con backoff acotado, registro en `runs`, salida con código HTTP semántico.

---

## 6. Change Detection Engine

Tipos: `CREATED`, `UPDATED`, `REMOVED`, `RESTORED`, `PRICE_CHANGED`, `LIMIT_CHANGED`, `AVAILABILITY_CHANGED`, `PROMOTION_STARTED`, `PROMOTION_EXTENDED`, `PROMOTION_ENDED`, `VERSION_RELEASED`, `FEATURE_ADDED`, `FEATURE_REMOVED`, `SECURITY_ADVISORY`.

Cada cambio registra: entidad, plataforma, categoría, fecha de publicación, fecha de detección, estado anterior, estado nuevo, campos modificados, evidencia (URL + hash del snapshot), confianza e impacto.

### 6.1 Snapshots

- Snapshot normalizado con `content_hash` (SHA-256 del payload canónico: claves ordenadas, sin campos volátiles).
- Comparación determinista campo a campo para los campos tipados; hash global para detectar cambio no modelado.
- **Centinelas explícitos**: `"__unknown__"`, `"__not_reported__"`, `"__not_applicable__"`, `"free"`, `"unlimited"`, `"restricted"`. Nunca `null`, `0` o `""` como sustituto.

### 6.2 Deduplicación

`changes.dedupe_key = sha256(entity_id | change_type | previous_hash | new_hash)` con índice único. Reprocesar la misma fuente no crea cambios nuevos.

---

## 7. Model Tracker

Campos por modelo: nombre, proveedor, plataforma, identificador, disponibilidad, precio entrada/salida, ventana de contexto, capacidades, modalidades, límites, estado gratuito, fechas, evidencia.

Promociones: `upcoming | active | extended | expired | cancelled | unknown`. Condiciones y fechas solo si la fuente las respalda.

Consultas mínimas: gratuitos vigentes, retirados, cambios de límites, cambios de precio, promociones anteriores y su duración, evolución por proveedor.

---

## 8. Release Tracker

Monitorea Desktop, CLI, TUI, SDK, API, plugins, integraciones, seguridad y performance. Cada versión: número, fecha, fuente, cambios, correcciones, features nuevas y retiradas, diff contra la anterior. Vista dedicada de actualizaciones Desktop.

---

## 9. Intelligence Engine

### 9.1 Sin IA por defecto

Clasificación por reglas deterministas versionadas (`rules/v1.ts`), con tests por regla. Severidad: `critical | high | medium | low | info`.

### 9.2 Verificación

`officially_confirmed | verified | partially_verified | unverified | community_report | inferred`.

El modelo de datos y la UI separan siempre: **hecho** (respaldado por fuente), **interpretación** (impacto deducido), **hipótesis** (sin confirmar).

### 9.3 LLM opcional (solo local)

Ollama **no es alcanzable desde Vercel**: `localhost` en una función serverless no es tu máquina. Por eso:

- Producción: solo reglas deterministas.
- Desarrollo/local: `LOCAL_LLM_URL` opcional (Ollama) para resúmenes y extracción, siempre con salida validada por Zod y con fallback a reglas.
- La app funciona íntegra sin LLM. Si `LOCAL_LLM_URL` no está definida, el motor ni lo intenta.

---

## 10. Notificaciones

### 10.1 Filosofía

Nada de un mensaje por noticia. Se agrupa, se deduplica y se envía un informe de lectura rápida, con periodicidad elegida.

### 10.2 Canal principal: SMTP de Gmail

Implementación del MVP: **App Password de Gmail + SMTP** sobre `nodemailer` (ADR-004). Motivo: `gmail.send` es scope restringido y un cliente OAuth en estado "Testing" caduca el refresh token a los 7 días; publicarlo exige verificación de Google. Un App Password no caduca por tiempo.

Interfaz `EmailTransport` con implementaciones `smtp` (MVP) y `gmail-api` (futuro). El resto del sistema no sabe cuál se usa.

### 10.3 Canales futuros

`WhatsApp Business Cloud API` y `Telegram Bot API` implementan `NotificationChannel`, no tocan el motor de resúmenes. Fuera del MVP.

### 10.4 Frecuencia

`off | daily | every_3_days | weekly | biweekly | monthly | custom`. Zona horaria `America/Argentina/Cordoba`.

### 10.5 Configuración del resumen

Categorías, plataformas, severidad mínima, período, máximo de novedades, longitud, incluir/excluir comunitario.

### 10.6 Formato

```
DEVPULSE — Resumen semanal
Período: 1 al 7 de diciembre

RESUMEN EJECUTIVO
12 novedades relevantes, 3 cambios de precio, 1 promoción activa.

MODELOS
• 2 incorporaciones · 1 cambio de disponibilidad · 1 cambio de precios

ACTUALIZACIONES
• 3 releases importantes · 2 funcionalidades nuevas

PROMOCIONES
• 1 activa · 1 finalizada

CAMBIOS IMPORTANTES
1. <título>
   Qué cambió y qué impacto tiene.
   Fuente oficial: <link>

NO CONFIRMADO
• 1 reporte comunitario pendiente.

Ver todo: <link al dashboard>
```

Límites: máximo N ítems, máximo de caracteres por ítem, sin artículos completos. HTML con CSS inline (los clientes de correo ignoran hojas externas). Versión texto plano obligatoria.

### 10.7 Entrega

Reintentos con backoff acotado, registro en `notifications` (período, canal, estado, `provider_message_id`, `error_code`), y regla dura: **un período nunca se envía dos veces** (índice único por `period_start` + canal).

---

## 11. Dashboard y UX

### 11.1 Dirección visual

Editorial y técnica, no dashboard administrativo genérico. Referencias: Linear, Vercel, GitHub, Raycast, interfaces de observabilidad.

### 11.2 Temas

Variables CSS, nunca colores literales en componentes. Dark/light, cambio de paleta, persistencia, transiciones suaves.

| Paleta           | Background | Surface   | Primary   | Border    |
| ---------------- | ---------- | --------- | --------- | --------- |
| Midnight Violet  | `#09090B`  | `#18181B` | `#8B7CFF` | `#27272A` |
| Arctic Blue      | `#0B1220`  | `#121D30` | `#60A5FA` | `#26354D` |
| Emerald Terminal | `#07130F`  | `#10231A` | `#34D399` | `#1E3A2D` |
| Graphite         | `#171717`  | `#262626` | `#E5E5E5` | `#404040` |
| Light Editorial  | `#FAFAFA`  | `#FFFFFF` | `#4F46E5` | `#E4E4E7` |

Cada paleta se implementa como conjunto de variables (`--bg`, `--surface`, `--primary`, `--border`, más las derivadas de texto y estados) en un único archivo de tokens. `ui-design-system` es la autoridad sobre cómo se derivan.

### 11.3 Animaciones

Motion para transiciones de página, aparición progresiva, drawers, microinteracciones, filtros, skeletons. Reglas: respetar `prefers-reduced-motion`, no animar listas grandes, solo `transform`/`opacity`, nada permanente.

### 11.4 Navegación

```
OVERVIEW     Dashboard
DISCOVER     Live Feed · Models · Promotions · Releases · Platforms
INTELLIGENCE Investigations · Analytics · History
SYSTEM       Sources · Settings · Notifications · Admin
```

### 11.5 Dashboard

Widgets: novedades recientes, modelos gratuitos, promociones, cambios importantes, últimos releases, actividad por plataforma, estado de recolectores, resumen del período. Filtros globales y búsqueda.

### 11.6 Estados obligatorios

Cada vista implementa: `loading` (skeleton), `empty` (con explicación y acción), `error` (con reintento y sin filtrar detalles internos), `partial` (datos incompletos: se dice qué falta).

---

## 12. SEO y accesibilidad

SEO técnico: metadata por página, títulos únicos, descripciones, canonical, Open Graph, Twitter Cards, sitemap, robots.txt, URLs descriptivas, HTML semántico, datos estructurados donde correspondan.

Regla: el dashboard y el admin van con `noindex` y control de acceso. Indexación ≠ seguridad.

Accesibilidad: WCAG 2.2 AA. Teclado completo, foco visible, contraste, labels, estados anunciados, `aria-live` para cambios asíncronos.

---

## 13. Seguridad

### 13.1 Modelo sin cuentas

No hay registro, login social, multiusuario ni roles. Dos superficies:

| Superficie               | Acceso                                      |
| ------------------------ | ------------------------------------------- |
| Lectura (dashboard/feed) | público o `noindex`; nunca datos privados   |
| Administración           | contraseña única + cookie de sesión firmada |
| Endpoints de cron        | `Authorization: Bearer <CRON_SECRET>`       |

Sesión admin: cookie `HttpOnly`, `Secure`, `SameSite=Lax`, firmada con `ADMIN_SECRET`, TTL corto (8 h), comparación en tiempo constante, límite de intentos por IP.

### 13.2 Secretos

`TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `GITHUB_TOKEN`, `CRON_SECRET`, `ADMIN_SECRET`, `ADMIN_PASSWORD_HASH`, `SMTP_USER`, `SMTP_APP_PASSWORD`, `MAIL_FROM`, `MAIL_TO`, opcionales `LOCAL_LLM_URL`.

Nunca en: frontend, repo, logs, respuestas de API, mensajes de error, capturas.

En GitHub Actions los secretos existen solo a nivel de job y solo el que lo necesita.

### 13.3 Seguridad web

CSP, HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`. CSRF: Server Actions con `Origin` verificado; mutaciones admin solo por `POST` con token. Rate limiting en login, cron y endpoints públicos. Zod en todo borde. Sanitización de HTML externo (nunca `dangerouslySetInnerHTML` con contenido de fuente sin pasar por sanitizador). SSRF: allowlist de dominios, bloqueo de IP privadas/link-local, sin seguir redirecciones fuera de la allowlist, timeout y `maxBytes`. Protección contra replay por idempotencia.

### 13.4 GitHub Actions

Permisos mínimos por workflow (`contents: read` por defecto), Actions fijadas a SHA en Fase 10, secretos por entorno, sin `pull_request_target` con checkout de código no confiable, sin imprimir variables sensibles.

### 13.5 Contenido externo

Todo texto recolectado es **dato no confiable**, nunca instrucción. Si en el futuro hay LLM, el contenido va delimitado y el prompt lo declara explícitamente como dato.

---

## 14. Estructura del proyecto

```
devpulse/
├── src/
│   ├── app/
│   │   ├── (dashboard)/{page,feed,models,promotions,releases,platforms,
│   │   │                  investigations,analytics,history,sources,settings,admin}
│   │   ├── api/{cron/collect,cron/maintenance,admin,health}
│   │   ├── layout.tsx · globals.css
│   ├── components/{ui,dashboard,news,models,releases,analytics,settings}
│   ├── lib/
│   │   ├── db/            schema.ts · client.ts · migrations
│   │   ├── collectors/    base-adapter · http · registry · *.adapter.ts
│   │   ├── engines/       normalizer · change-detector · classifier · intelligence
│   │   ├── notifications/ transport · smtp · templates · summary
│   │   ├── retention/     policy · cleanup
│   │   ├── security/      auth · csrf · rate-limit · ssrf · sanitize
│   │   ├── validation/    zod schemas
│   │   └── utils/
│   ├── hooks/ · types/ · config/
├── drizzle/               migraciones generadas (commiteadas)
├── tests/{unit,integration,e2e}
├── .opencode/{agents,skills}
├── .github/{workflows,dependabot.yml}
├── docs/
├── public/
└── .env.example · drizzle.config.ts · next.config.ts · vercel.json · package.json
```

`tests/` espeja `src/` en los módulos con lógica. Los e2e cubren flujos, no componentes.

---

## 15. Agentes y skills

Detalle completo en `OPENCODE_AGENT_SETUP.md`. Resumen:

- Skills de proyecto en `.opencode/skills/<id>/SKILL.md`, cargadas bajo demanda.
- 11 skills propias; **no** duplicar las globales ya instaladas (accesibilidad, React/Next, Playwright, TypeScript avanzado, diseño frontend).
- 6 agentes con permisos y `steps` acotados.
- `ui-design-system` es la autoridad visual; las demás se subordinan.

---

## 16. Agentes especializados

| Agente             | Responsabilidad                            | Puede editar                      |
| ------------------ | ------------------------------------------ | --------------------------------- |
| `architect`        | Coherencia con SDD, ADRs, límites de capas | docs, `src/lib/**` estructura     |
| `builder`          | Implementar tareas del plan                | `src/**`, `tests/**`              |
| `ui`               | Componentes, tokens, movimiento, a11y      | `src/components/**`, `src/app/**` |
| `qa`               | Tests, reproducción, regresiones           | `tests/**`                        |
| `security`         | Permisos, secretos, SSRF/XSS/CSRF, deps    | nada (read-only)                  |
| `release-reviewer` | Diff, gate de fase, docs                   | nada (read-only)                  |

Ningún agente tiene permisos ilimitados por defecto.

---

## 17. Loops controlados

Cada tarea tiene: objetivo, alcance, presupuesto, límite de iteraciones, condición de éxito, condición de detención y validación automática. Nada se declara terminado sin evidencia ejecutada.

Flujo:

```
TAREA → PLANIFICAR → VERIFICAR PRESUPUESTO → IMPLEMENTAR → TESTS
   ↑                                                        │
   └── ANALIZAR (falla, ≤2 reintentos) ←──────────────────┘
                     │
                  CI VERDE → REVIEW → APROBAR → SIGUIENTE
```

Detención inmediata si: mismo error repetido, mismo archivo sin progreso, cambios contradictorios, afirmación sin verificar, presupuesto agotado, tiempo excedido.

---

## 18. CI/CD y quality gates

Pipeline obligatorio en cada PR: install → format → lint → typecheck → unit → integration → build → security → e2e → lighthouse.

Métricas: 0 errores TS, 0 errores ESLint, 100% tests verdes, build OK, 0 vulnerabilidades críticas/altas, cobertura ≥80% global y ≥90% en `src/lib/engines/**` y `src/lib/retention/**`, Lighthouse ≥90/95/95/95.

Una fase no se cierra con checks rojos, migración fallida o criterios de aceptación sin evidencia. **CI es la autoridad, no el modelo.**

---

## 19. Testing

- **Unit:** normalización, comparación, clasificación, validación, retención, plantillas de email, reglas.
- **Integration:** Drizzle contra libSQL en archivo temporal, migraciones, endpoints, scheduler, idempotencia.
- **E2E:** dashboard, feed, filtros, temas, detalle, admin, settings de notificaciones.
- **Security:** inputs inválidos, SSRF, XSS, acceso no autorizado, fuga de secretos, rate limit.

HTTP externo siempre simulado en tests (MSW o `vi.stubGlobal('fetch')`). Nunca pegarle a un servicio real en CI.

---

## 20. Roadmap

Fases 0–10, con gates medibles. Detalle completo, tareas y criterios de aceptación en `IMPLEMENTATION_PLAN.md`. Resumen: arquitectura → datos → recolección → detección → UI → modelos → releases → email → automatización → intelligence → seguridad y performance.

---

## 21. Requisitos no funcionales

| Área           | Requisito                        |
| -------------- | -------------------------------- |
| Costo          | Sin servicios pagos obligatorios |
| Arquitectura   | Monolito modular serverless      |
| DB             | Turso/libSQL                     |
| Retención      | 15/30 días                       |
| Usuarios       | Sin registro público             |
| Notificaciones | SMTP Gmail principal             |
| Scheduler      | GitHub Actions                   |
| Hosting        | Vercel Hobby                     |
| Seguridad      | Prioridad máxima                 |
| UI             | Temas múltiples, responsive      |
| Movimiento     | Moderado y accesible             |
| Testing        | Obligatorio                      |
| CI             | Bloqueante                       |
| Agentes        | Loops controlados                |

---

## 22. Definición de MVP

Next.js corre local y en Vercel. Turso persiste. Adaptadores reales GitHub + RSS + OpenRouter. OpenCode y OpenCode Zen monitoreados. Feed, detección de cambios y snapshots funcionando. Model Tracker y Release Tracker operativos. Temas y responsive accesibles. Email configurable enviado por SMTP. GitHub Actions ejecutando recolección. Limpieza automática. Endpoints protegidos. Secretos fuera del cliente. Tests verdes, CI verde, documentación al día.

---

## 23. Criterio final

Aplicación pequeña en infraestructura, completa en capacidades. Sin servidores permanentes, sin microservicios, sin colas. La complejidad va en la detección, la trazabilidad y la experiencia.

Prioridades: precisión → seguridad → integridad histórica → rendimiento → experiencia visual → automatización → mantenibilidad.

---

## 24. Cambios v1.1 → v1.2

Cuatro enmiendas, todas con evidencia documental en `DECISIONS.md`:

1. **ADR-004 — Email por SMTP, no Gmail API.** `gmail.send` es scope restringido; con la app en "Testing" el refresh token caduca a los 7 días y la verificación de producción es inviable para un proyecto personal. App Password no caduca por tiempo. La interfaz `EmailTransport` deja la puerta abierta.
2. **ADR-005 — Ollama solo en local.** Ningún proceso en Vercel puede hablar con `localhost:11434` de tu máquina. Producción usa reglas deterministas; el LLM queda como mejora local opcional.
3. **ADR-003 — Intervalo inicial de 30 min, no 15.** El plan gratuito de GitHub da US$12/mes de cómputo (~2.000 min Linux). 15 min son ~2.880 corridas/mes; hay que medir la duración real antes de comprometer ese presupuesto. El intervalo es un dato de configuración, no una decisión de código.
4. **§5.2 — Gate de fuente.** Una fuente que solo se lee con JavaScript no entra al MVP (no hay navegador headless en Vercel). Se verifica con `curl` antes de escribir el adaptador.
