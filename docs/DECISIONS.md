# DevPulse — Registro de Decisiones (ADR)

Cada ADR: contexto, decisión, evidencia, consecuencias, condición de revisión. Si una decisión cambia, se agrega un ADR nuevo que la supersede; no se reescribe el historial.

---

## ADR-001 — Monolito modular en Next.js

**Estado:** aceptada (2026-12-04)

**Contexto:** el diseño original contemplaba Next.js + backend FastAPI. Dos runtimes, dos despliegues, dos configuraciones y un proceso que debía sobrevivir entre requests.

**Decisión:** una sola app Next.js con capas internas (`app → services → core → data`) y límites verificables por lint de imports.

**Evidencia:** Vercel ejecuta funciones efímeras; un host Python permanente exige un segundo proveedor y, en planes gratuitos, suspensión por inactividad o cold start prolongado. Nada del producto necesita estado en memoria.

**Consecuencias:** menos superficie operativa; todo el procesamiento debe ser corto e idempotente. El límite de duración de una función obliga a partir recolecciones largas por fuente.

**Revisión:** si una recolección real supera repetidamente el límite de duración aun partida por fuente. Eso indicaría un worker aparte, no adelantar esa decisión.

---

## ADR-002 — Turso/libSQL como persistencia

**Estado:** aceptada, con verificación de cuota pendiente en Fase 0.

**Contexto:** SQLite en archivo no sirve en serverless: el filesystem de las funciones no es persistente.

**Decisión:** Turso con Drizzle (`dialect: "turso"` → `drizzle-kit`; `drizzle-orm/libsql` → runtime). Archivo SQLite local en desarrollo, mismas migraciones.

**Evidencia:** `drizzle-kit` tiene dialecto propio para Turso y `drizzle-orm/libsql/node` soporta `file:`, `http:` y `libsql:`, así que un solo driver cubre dev y prod.

**Consecuencias:** el diseño no depende de la cuota exacta del plan gratuito, pero el volumen **sí** debe medirse: cada corrida escribe snapshots. Gate en Fase 1: proyectar filas/mes y confirmar que entra en la cuota vigente al momento de crear la cuenta.

**Revisión:** si la proyección de Fase 1 no entra en el plan gratuito, migrar a Postgres gratuito (Neon/Supabase) — el cambio queda contenido en `src/lib/db/**` si las consultas no usan SQLite-ismos.

---

## ADR-003 — GitHub Actions como scheduler, intervalo inicial 30 min

**Estado:** aceptada; intervalo final cerrado en Fase 8 (30 min).

**Contexto:** Vercel Hobby limita los Cron Jobs a **una vez por día** con precisión de ±59 min: no sirve para polling de 15 min. Además, Vercel **no reintenta** una invocación fallida.

**Decisión:** GitHub Actions dispara `POST /api/cron/collect` con `CRON_SECRET`. Vercel Cron queda solo para mantenimiento diario. Intervalo inicial 30 min; 15 min solo si el presupuesto medido lo permite.

**Evidencia:**

- Vercel: Hobby = 100 cron jobs/proyecto, mínimo una vez al día, precisión por hora; expresiones más frecuentes fallan el deploy.
- GitHub: los runners estándar son gratis e ilimitados en repos **públicos**; en privados, GitHub Free incluye US$12/mes de cómputo y Linux 2-core cuesta US$0,006/min ≈ 2.000 min/mes.

**Presupuesto (aritmética explícita):**

| Intervalo | Corridas/mes | × 0,5 min | Minutos/mes | Costo aprox. | Queda para CI (de 2.000) |
| --------- | ------------ | --------- | ----------- | ------------ | ------------------------ |
| 15 min    | 2.880        |           | 1.440       | US$8,64      | 560 min                  |
| 30 min    | 1.440        |           | 720         | US$4,32      | 1.280 min                |
| 60 min    | 720          |           | 360         | US$2,16      | 1.640 min                |

Supuesto de 0,5 min por corrida: **medido en Fase 8**, ver abajo.

**Medición real (Fase 8, 2026-12-22):** repo **público** ⇒ runners estándar gratis e ilimitados, presupuesto de minutos no aplica. Antes de optimizar, la corrida programada `51110774175` (job `157830204790`) tardó ~7m24s en el paso `collect`: cuello de botella N+1 (~5.400 queries secuenciales a Turso remoto, una por entidad/documento en persistencia, detección de cambios, proyección de modelos/releases y retiro). Se batchificaron esas cinco rutas a consultas por lotes (`chunks` de 100–200), manteniendo semántica e idempotencia (308 tests unitarios en verde). Medición local post-optimización sobre SQLite en archivo (8 fuentes, ~800 ítems, fetch real): **3,4–9,9 s** pared incluyendo migración/seed en frío. Queda confirmar en GitHub Actions con la BD remota que la duración media baja de 60 s (gate F8); `timeout-minutes: 20` da holgura.

**Consecuencias:** repo público + intervalo final **30 min** (sin costo de cómputo; 15 min no aporta y aumenta carga sobre fuentes y BD), `concurrency` para no solapar y `timeout-minutes: 20` en el job. Los workflows programados se desactivan tras 60 días de inactividad del repo: el mantenimiento diario detecta recolecciones vencidas y avisa. Cron de GitHub puede demorarse en horas pico: el sistema reconcilia por `last_success_at`, no por hora exacta.

**Revisión:** si tras desplegar la optimización la duración media en Actions sigue ≥ 60 s, particionar la recolección por fuente en jobs paralelos antes de considerar un worker aparte.

---

## ADR-004 — Email por SMTP de Gmail con App Password (supersede "Gmail API + OAuth")

**Estado:** aceptada (2026-12-04)

**Contexto:** el SDD v1.1 pedía Gmail API con OAuth y scope de solo envío.

**Hallazgo:** `gmail.send` es un **scope restringido**. Un proyecto de Google Cloud con consent screen de tipo "external" y estado "Testing" recibe refresh tokens que **expiran a los 7 días**. Publicar la app para producción con scopes restringidos requiere el proceso de verificación de Google (incluye evaluación de seguridad de terceros para scopes restringidos). Para un producto de un solo usuario, eso es un bloqueo permanente disfrazado de tarea de configuración.

**Decisión:** MVP con **SMTP de Gmail + App Password** (requiere 2FA en la cuenta) sobre `nodemailer`. Interfaz `EmailTransport` con implementaciones `smtp` y, a futuro, `gmail-api`.

**Evidencia:** documentación de Google sobre expiración de refresh tokens (7 días en "Testing"), y la naturaleza restringida del scope de envío de Gmail.

**Consecuencias:** cero registro de app, cero tokens que caducan por tiempo. Riesgo: si se cambia la contraseña de la cuenta o se revoca el App Password, hay que actualizar el secreto (falla explícita, no silenciosa; el registro de entregas lo detecta). Cuota de envío de Gmail: apta para resúmenes personales, no para envío masivo.

**Revisión:** si el producto se abre a otros usuarios, ahí sí OAuth con app verificada. La interfaz ya está preparada.

---

## ADR-005 — LLM solo en modo local

**Estado:** aceptada (2026-12-04)

**Contexto:** el SDD v1.1 ofrecía Ollama "opcional" para clasificación y resúmenes.

**Hallazgo:** una función de Vercel no puede alcanzar `http://localhost:11434` de tu máquina; no hay red compartida. "Opcional" en producción significa _no disponible_.

**Decisión:** producción solo reglas deterministas versionadas. `LOCAL_LLM_URL` opcional en desarrollo; si no está definida, el motor no intenta conectarse. Toda salida de LLM se valida con Zod y cae a reglas si no valida.

**Consecuencias:** el producto es reproducible y auditable. El LLM no puede introducir un hecho: solo puede proponer una clasificación que las reglas o la evidencia confirman.

**Revisión:** si se contrata un endpoint remoto, entra como proveedor más detrás de la misma interfaz, con presupuesto y kill switch.

---

## ADR-006 — Seguridad sin cuentas

**Estado:** aceptada

**Contexto:** un solo usuario; un sistema de cuentas agrega superficie sin aportar valor.

**Decisión:**

- Lectura: pública o `noindex`, jamás con datos privados.
- Admin: contraseña única (hash `scrypt`/`argon2` en `ADMIN_PASSWORD_HASH`), cookie firmada `HttpOnly`/`Secure`/`SameSite=Lax`, TTL 8 h, comparación en tiempo constante, límite de intentos.
- Cron: `Authorization: Bearer <CRON_SECRET>` comparado en tiempo constante.
- Recolección manual: mismo endpoint, mismo secreto, botón server-side (el secreto nunca llega al browser).

**Consecuencias:** no se puede "recuperar contraseña". Si se pierde, se rota `ADMIN_PASSWORD_HASH` y se hace redeploy. Documentado en el README.

**Revisión:** no.

---

## ADR-007 — Clasificación determinista primero

**Estado:** aceptada

**Decisión:** reglas versionadas en `src/lib/engines/rules/v1.ts`, cada una con test y con ejemplo real en el fixture. El LLM (local) es complementario.

**Consecuencias:** un cambio de clasificación es un cambio de código revisable, con diff y test. La UI puede mostrar por qué se clasificó así (`matched_rule`).

**Revisión:** cuando las reglas superen ~40 y empiecen a contradecirse; ahí se parte en reglas por plataforma.

---

## ADR-008 — Retención 15/30 días con borrado transaccional

**Estado:** aceptada

**Decisión:** retención como política de aplicación (`HISTORY_RETENTION_DAYS`), no del proveedor. Borrado en transacción, con conteos antes/después registrados, y `pinned` para lo que se quiere conservar.

**Consecuencias:** el borrado es una operación observable, no un `DELETE` suelto. Un error de DB aborta la corrida; nunca se interpreta como "no hay datos".

**Revisión:** no.

---

## ADR-009 — CI como autoridad, con la excepción del repo de un solo humano

**Estado:** aceptada, con una salvedad explícita

**Decisión:** la rama principal solo recibe PRs con checks verdes. El agente no decide que terminó: lo decide el CI.

**Salvedad:** GitHub no permite aprobar el PR propio. Con un único mantenedor, exigir "1 approval" bloquearía todos los merges. Configuración: PR obligatorio, **0 approvals requeridos**, checks requeridos, sin force push, historial lineal. La revisión humana ocurre leyendo el diff antes de mergear, no como requisito del formulario.

**Consecuencias:** el gate real son los checks, no el botón de aprobación. Por eso el pipeline debe cubrir lo que un revisor miraría: tipos, tests, build, seguridad, presupuesto de bundle.

**Revisión:** si se suma otra persona, subir a 1 approval y CODEOWNERS.

---

## ADR-010 — Una sola fuente de verdad visual

**Estado:** aceptada

**Contexto:** el SDD v1.1 listaba 8 skills de diseño. Varias se contradicen (p. ej. una pide densidad alta y otra pide aire editorial).

**Decisión:** `ui-design-system` es la autoridad: tokens, escala tipográfica, espaciado, radios, movimiento. Las skills globales de diseño (`frontend-design`, `high-end-visual-design`, `emil-design-eng`, `web-design-guidelines`) se usan como **inspiración**, y si contradicen los tokens, pierden.

**Consecuencias:** menos contexto consumido y decisiones visuales consistentes.

**Revisión:** no.

---

## Deudas aceptadas al inicio (visibles, no ocultas)

| Deuda                              | Por qué se acepta                                  | Cuándo se paga                        |
| ---------------------------------- | -------------------------------------------------- | ------------------------------------- |
| Sin navegador headless             | Costo y peso; Vercel serverless no lo soporta bien | Solo si una fuente crítica es JS-only |
| WhatsApp / Telegram                | Integración alta vs. valor                         | Post-MVP                              |
| Sin multi-usuario                  | Un solo usuario real                               | Si el producto se publica             |
| Sin búsqueda full-text avanzada    | SQLite `LIKE` + índices alcanza hasta ~50k filas   | Si el feed supera ese volumen         |
| Backups: export periódico, no PITR | Turso gratuito no garantiza PITR                   | Si el dato se vuelve irrecuperable    |
| CSP con `unsafe-inline`            | Next inyecta scripts inline sin nonce              | F10, con middleware + nonce           |
