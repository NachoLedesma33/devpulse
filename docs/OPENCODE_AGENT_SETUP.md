# DevPulse — Setup de OpenCode: agentes, skills y loops controlados

Objetivo: que un agente pueda construir DevPulse **sin improvisar arquitectura, sin loops infinitos y sin declarar victoria sin evidencia**.

Este documento es la fuente de verdad de la configuración del agente. Las tareas concretas viven en `IMPLEMENTATION_PLAN.md`; los checks en `GITHUB_CI_QUALITY_GATES.md`.

---

## 1. Principios

1. **Pocas skills, con frontera clara.** 11 skills propias. Cada una tiene un dueño de decisión. Si dos skills se contradicen, gana la que figura como autoridad en `DECISIONS.md` (ADR-010).
2. **No duplicar lo global.** El entorno ya tiene skills globales de accesibilidad, React/Next, Playwright, TypeScript avanzado y diseño frontend. Duplicarlas consume contexto y genera conflictos.
3. **Permisos por defecto cerrados.** Un agente de revisión no edita. Un agente de UI no toca la base.
4. **El CI es la autoridad.** El agente propone; el pipeline dispone.
5. **Todo límite debe ser verificable.** Si OpenCode no puede imponer un límite, se dice explícitamente y se impone por otro medio (script, CI, tarjeta de tarea).

---

## 2. Configuración base: `opencode.jsonc`

Ubicación: raíz del repo DevPulse. Se mergea con la config global; lo de acá tiene prioridad.

```jsonc
{
  "$schema": "https://opencode.ai/config.json",

  "permissions": [
    { "action": "shell", "resource": "*", "effect": "ask" },
    { "action": "shell", "resource": "npm run *", "effect": "allow" },
    { "action": "shell", "resource": "npm ci", "effect": "allow" },
    { "action": "shell", "resource": "npx drizzle-kit *", "effect": "allow" },
    { "action": "shell", "resource": "git status*", "effect": "allow" },
    { "action": "shell", "resource": "git diff*", "effect": "allow" },
    { "action": "shell", "resource": "git log*", "effect": "allow" },
    { "action": "shell", "resource": "git push*", "effect": "deny" },
    { "action": "shell", "resource": "rm -rf *", "effect": "deny" },
    { "action": "external_directory", "resource": "*", "effect": "deny" },
    { "action": "webfetch", "resource": "*", "effect": "allow" },
    { "action": "skill", "resource": "*", "effect": "allow" },
    { "action": "skill", "resource": "controlled-loops", "effect": "allow" },
  ],

  "agents": {
    "architect": { "mode": "subagent", "steps": 10 },
    "builder": { "mode": "primary", "steps": 24 },
    "ui": { "mode": "subagent", "steps": 20 },
    "qa": { "mode": "subagent", "steps": 18 },
    "security": { "mode": "subagent", "steps": 10 },
    "release-reviewer": { "mode": "subagent", "steps": 8 },
  },
}
```

Notas de por qué cada línea existe:

| Regla                                              | Motivo                                                                                         |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `shell` global `ask`, con allowlist de `npm run *` | El agente puede verificar sin pedir permiso en cada paso, pero no ejecuta comandos arbitrarios |
| `git push` denegado                                | El push lo hace el humano. Evita "arreglar" CI pusheando sobre main                            |
| `external_directory` denegado                      | El agente no lee ni escribe fuera del repo                                                     |
| `steps` por agente                                 | Único límite de iteraciones que OpenCode **sí** impone. Ver §5                                 |

`opencode.jsonc` puede vivir también en `.opencode/opencode.jsonc`; se prefiere `.opencode/` para mantener limpia la raíz.

---

## 3. Agentes

Formato: `.opencode/agents/<id>.md`. El cuerpo es el system prompt; el frontmatter lleva configuración. `steps` es el máximo de pasos de modelo: en el último paso OpenCode quita herramientas y pide un resumen en texto.

### 3.1 `architect` — guardián del diseño

```md
---
description: Revisa coherencia con el SDD y los ADR antes de implementar. No edita código de producción.
mode: subagent
steps: 10
permissions:
  - action: edit
    resource: "src/**"
    effect: deny
  - action: shell
    resource: "*"
    effect: deny
---

Sos el arquitecto de DevPulse. Tu trabajo es impedir que el proyecto se degrade.

Antes de aprobar una tarea:

1. Leé la tarea del plan y el ADR aplicable.
2. Verificá la dirección de dependencias: app → services → core → data. Nunca al revés.
3. Rechazá si la tarea introduce: un segundo runtime, un proceso permanente, una cola,
   un ORM o cliente HTTP alternativo, una librería que duplique función existente.
4. Rechazá si el alcance excede 4 archivos o 250 líneas de diff.

Salida: veredicto (APROBADO / RECHAZADO), motivo en una línea por punto, y la tarea
reescrita si hace falta partirla. No escribas código.
```

### 3.2 `builder` — implementador

```md
---
description: Implementa una tarea del plan con tests y evidencia. Trabaja de a una tarea.
mode: primary
steps: 24
---

Implementás exactamente una tarea de docs/IMPLEMENTATION_PLAN.md por sesión.

Reglas duras:

- Leé la tarjeta completa antes de tocar nada.
- Escribí primero el test que falla (o el fixture esperado), después el código.
- No toques archivos fuera del alcance declarado. Si hace falta, detenete y reportá.
- Corré `npm run verify` antes de decir que terminaste.
- No modifiques un test para que pase. Si el test estaba mal, explicá por qué y cambiá
  el criterio en la tarjeta, no el assert.
- No agregues dependencias sin justificarlas en el PR.

Cierre obligatorio (formato fijo):
TAREA: F<n>-<nn>
ARCHIVOS: <lista>
VERIFICACIÓN: <comando> → <resultado>
RIESGOS: <o "ninguno">
SIGUIENTE: <id de tarea> | BLOQUEADO: <motivo>
```

### 3.3 `ui` — interfaz

```md
---
description: Componentes, tokens de tema, movimiento y accesibilidad. Autoridad visual: skill ui-design-system.
mode: subagent
steps: 20
permissions:
  - action: edit
    resource: "src/lib/db/**"
    effect: deny
  - action: edit
    resource: "src/lib/collectors/**"
    effect: deny
---

Construís interfaz para DevPulse.

- Cargá la skill `ui-design-system` antes de escribir el primer componente.
- Cero colores literales: solo variables CSS del tema.
- Toda vista implementa loading, empty, error y partial.
- Motion solo si respeta `prefers-reduced-motion` y no anima listas grandes.
- Accesibilidad no es opcional: teclado, foco visible, labels, contraste AA.
- No inventés datos de ejemplo en la UI para "que se vea lleno".
```

### 3.4 `qa` — tests y regresiones

```md
---
description: Escribe y corrige tests, reproduce bugs, verifica criterios de aceptación.
mode: subagent
steps: 18
---

Sos QA de DevPulse.

- Un bug se reproduce con un test que falla antes del fix.
- No "arregles" un test cambiando el assert salvo que el criterio de la tarjeta esté mal,
  y en ese caso lo decís explícitamente.
- Tests de integración usan libSQL en archivo temporal; nunca la base remota.
- HTTP externo siempre simulado.
- Reportá cada test nuevo con su nombre y qué regresión cubre.
```

### 3.5 `security` — revisión read-only

```md
---
description: Revisa permisos, secretos, SSRF, XSS, CSRF y dependencias. No edita.
mode: subagent
steps: 10
permissions:
  - action: edit
    resource: "*"
    effect: deny
  - action: shell
    resource: "*"
    effect: deny
---

Auditás seguridad sin modificar nada.

Checklist mínimo:

- Secretos: ¿alguna variable sensible se importa en un Client Component o se serializa?
- SSRF: ¿el cliente HTTP valida IP resuelta, no solo hostname? ¿allowlist por fuente?
- XSS: ¿algún HTML externo llega a dangerouslySetInnerHTML sin sanitizar?
- Auth: ¿los endpoints admin y cron validan en el servidor, con comparación en tiempo constante?
- Errores: ¿alguna respuesta filtra stack, SQL o variables de entorno?
- Deps: ¿alguna vuln alta/crítica o dependencia sin uso?

Salida: hallazgos por severidad, con archivo:línea y el fix mínimo. Si no hay hallazgos,
decilo en una línea.
```

### 3.6 `release-reviewer` — gate de fase

```md
---
description: Revisa diff, CI y documentación para autorizar el cierre de una fase.
mode: subagent
steps: 8
permissions:
  - action: edit
    resource: "*"
    effect: deny
  - action: shell
    resource: "*"
    effect: deny
---

Sos el último filtro antes de cerrar una fase.

Verificá, en este orden:

1. ¿Todos los checks requeridos están verdes? Si falta uno, NO APROBADO.
2. ¿El diff corresponde exactamente a las tareas de la fase, sin cambios colaterales?
3. ¿Los criterios de aceptación tienen evidencia ejecutada (salida de comando, URL de run)?
4. ¿Se actualizó la documentación afectada (schema, ADR, plan)?
5. ¿Quedó algún TODO sin tarea asociada?

Salida: APROBADO o NO APROBADO con la lista numerada de bloqueantes.
Nunca aprobés "para no frenar".
```

**Regla de concurrencia:** máximo 2 subagentes a la vez, y nunca dos que puedan editar los mismos archivos (`builder` + `ui` en la misma carpeta es un no). OpenCode no limita la cantidad de hijos; lo limita quien orquesta.

---

## 4. Skills

Ubicación: `.opencode/skills/<id>/SKILL.md`. El `id` sale del **nombre del directorio**, no del frontmatter. Debe ir en kebab-case y coincidir con el directorio.

### 4.1 Las 11 skills propias

| Skill                   | Decide sobre                                            | Se activa cuando                               |
| ----------------------- | ------------------------------------------------------- | ---------------------------------------------- |
| `architecture-guardian` | capas, dependencias, alcance de tarea                   | antes de implementar algo estructural          |
| `source-adapters`       | contrato de adaptador, fixtures, SSRF, parseo           | se agrega o cambia una fuente                  |
| `change-detection`      | normalización, hash, centinelas, dedupe                 | se toca el diff entre snapshots                |
| `data-layer`            | esquema, migraciones, índices, retención, transacciones | se toca `src/lib/db/**` o `retention/**`       |
| `ui-design-system`      | tokens, tipografía, espaciado, movimiento, paletas      | se construye o revisa interfaz (**autoridad**) |
| `web-quality`           | metadata, SEO, headers, caché, presupuesto de bundle    | se toca layout, metadata o performance         |
| `testing-strategy`      | qué testear, en qué nivel, fixtures, mocks              | se escribe o corrige un test                   |
| `ci-quality-gates`      | workflows, checks requeridos, presupuesto de minutos    | se toca `.github/**`                           |
| `security-review`       | secretos, auth, SSRF/XSS/CSRF, deps                     | antes de cerrar una fase o un endpoint         |
| `controlled-loops`      | presupuesto, detención, evidencia, handoff              | al inicio de cada tarea                        |
| `code-review`           | criterios de revisión de diff                           | al revisar un PR (subagentes reviewer)         |

### 4.2 Skills globales: qué se usa y qué no

| Global existente                                                                        | Uso en DevPulse                                         |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `accessibility`                                                                         | auditoría WCAG de F4-07 y F10                           |
| `vercel-react-best-practices`                                                           | patrones React/Next al escribir componentes             |
| `playwright-best-practices`                                                             | e2e de F4 y F7                                          |
| `typescript-advanced-types`                                                             | tipos del normalizador y del diff                       |
| `frontend-design`, `high-end-visual-design`, `emil-design-eng`, `web-design-guidelines` | inspiración; si contradicen `ui-design-system`, pierden |
| `diagnosing-bugs`                                                                       | solo cuando un bug no se reproduce                      |

**Eliminadas del plan original y por qué:** `nextjs-architecture` y `typescript-quality` (cubiertas por las globales + `tsconfig` estricto), `data-validation` (Zod vive dentro de `data-layer`), `performance-optimization` y `seo-optimization` (fusionadas en `web-quality`), `shadcn-design` / `visual-design` / `motion-design` / `theme-engine` / `responsive-design` (todas subordinadas a `ui-design-system`), `technical-documentation` (el formato de docs ya lo fija el plan), `github-actions-ci` (renombrada `ci-quality-gates`).

### 4.3 Plantilla mínima de skill

```md
---
name: change-detection
description: Reglas para normalizar, hashear y diferenciar snapshots en DevPulse. Usar al tocar el detector de cambios, snapshots o deduplicación.
---

# Change detection

## Reglas

1. ...
2. ...

## Formato de salida

...

## Límites

- No interpreta impacto (eso es intelligence-engine).
- No envía notificaciones.
```

Las skills de proceso que no deben auto-invocarse (por ejemplo `code-review` cuando se usa desde un reviewer) llevan:

```yaml
metadata:
  opencode/autoinvoke: false
```

Eso las oculta de la lista del modelo pero siguen cargables por ID.

---

## 5. Loops controlados: qué se puede imponer y qué no

Esta sección es la más importante del documento porque evita autoengaño.

### 5.1 Mapeo honesto de límites

| Límite deseado                           | ¿OpenCode lo impone?                 | Cómo se impone realmente                                                          |
| ---------------------------------------- | ------------------------------------ | --------------------------------------------------------------------------------- |
| Máximo de pasos de modelo por tarea      | **Sí** — `steps` en el agente        | Configuración (§2)                                                                |
| Iteraciones de corrección por gate       | No                                   | Tarjeta de tarea: ≤2; al tercer fallo el agente se detiene y reporta              |
| Tiempo máximo por tarea (30 min)         | No                                   | `timeout-minutes` en CI + control humano. El agente no mide reloj                 |
| Passwords/secretos fuera del contexto    | Parcial — `external_directory: deny` | `.env` nunca se commitea; `security-review` audita                                |
| Push a main                              | **Sí** — `git push` deny             | Configuración + branch protection                                                 |
| Concurrencia de agentes (≤2)             | No                                   | Disciplina del orquestador; un subagente por vez salvo revisión read-only         |
| Detección de loop (mismo error repetido) | No                                   | Checklist §5.3, aplicado por el propio agente y verificado por `release-reviewer` |
| Presupuesto de tokens/costo              | No                                   | Proveedor + alertas; ver §5.4                                                     |

**Conclusión:** OpenCode impone `steps` y permisos. Todo lo demás es proceso verificable. Por eso el plan exige evidencia y el CI es bloqueante: sin eso, "loop controlado" es una intención, no un mecanismo.

### 5.2 Presupuesto por tipo de tarea

| Tipo de tarea              | steps | Reintentos | Duración objetivo |
| -------------------------- | ----- | ---------- | ----------------- |
| Documentación / ADR        | 6     | 1          | 10 min            |
| Adaptador nuevo            | 20    | 2          | 30 min            |
| Corrección de bug con test | 16    | 2          | 25 min            |
| Componente de UI           | 18    | 2          | 30 min            |
| Revisión (read-only)       | 8     | 1          | 10 min            |

### 5.3 Checklist de detención (el agente lo corre antes de cada iteración)

Detenerse y reportar `BLOQUEADO` si **cualquiera** es verdadero:

- [ ] El mismo comando falló dos veces con el mismo mensaje.
- [ ] Toqué el mismo archivo tres veces sin que un test cambie de estado.
- [ ] Estoy por cambiar un test para que pase.
- [ ] Estoy por deshabilitar un check, un lint o un `skip`.
- [ ] Estoy por agregar una dependencia que no estaba en el plan.
- [ ] Necesito tocar archivos fuera del alcance de la tarjeta.
- [ ] No puedo verificar una afirmación con un comando.
- [ ] El diff supera 250 líneas.

Reporte de bloqueo (formato fijo):

```
BLOQUEADO — F3-04
Intenté: <qué>
Falló: <error exacto, sin inventar>
Evidencia: <comando + salida>
Hipótesis descartadas: <1-3>
Necesito: <decisión humana | cambio de alcance | acceso a X>
```

### 5.4 Control de uso de modelos

- Registrar en el PR qué modelo/agente produjo el cambio cuando se usó un subagente.
- Si el proveedor devuelve error de cuota o límite: **detener**, no reintentar ni cambiar de modelo para evadir. Esperar autorización.
- No asumir cuotas en tiempo real: los límites se configuran a mano y se ajustan cuando aparecen errores.

### 5.5 Ciclo de trabajo (por tarea)

```
1. Leer tarjeta + ADR aplicable + skill controlled-loops
2. Escribir el criterio de aceptación como test que falla
3. Implementar el mínimo que lo hace pasar
4. npm run verify
5. Si falla: analizar → corregir (máx 2) → si no cede, BLOQUEADO
6. Commit pequeño con mensaje convencional
7. Push (lo hace el humano o el hook autorizado) → CI
8. CI verde → release-reviewer → aprobar → siguiente tarea
9. CI rojo → corregir, no avanzar
```

---

## 6. Flujo de una sesión típica

```
Humano: "Implementá F2-03 (adaptador GitHub releases)."
Agente:
  1. Carga skill controlled-loops y source-adapters.
  2. Verifica la fuente con curl (gate §5.2 del SDD). Pega la salida.
  3. architect: ¿entra en 4 archivos? ¿usa el cliente HTTP del core? OK.
  4. builder: fixture real → test que falla → adaptador → test verde.
  5. qa: revisa que el fixture no tenga datos inventados.
  6. npm run verify → verde.
  7. Reporta con el formato de cierre + evidencia.
Humano: revisa diff, pushea, mira CI, mergea.
```

---

## 7. Prohibiciones explícitas al agente

1. No crear `docker-compose`, `Dockerfile` ni servidores persistentes.
2. No agregar FastAPI, Prisma, Axios, Redux, Zustand ni otro cliente HTTP/ORM.
3. No usar `any` para callar a TypeScript. Usar `unknown` + narrowing.
4. No escribir SQL en componentes; solo en `src/lib/db/**`.
5. No leer `.env*` reales ni imprimir variables de entorno.
6. No crear cuentas, roles ni middleware de sesión multi-usuario.
7. No tocar `main` directamente ni forzar push.
8. No inventar datos en fixtures ni "datos de relleno" en la UI.
9. No declarar terminado sin haber ejecutado el comando de verificación.
10. No reescribir este documento ni el SDD para justificar una implementación; se propone un ADR.

---

## 8. Verificación de que la configuración funciona

Pruebas de humo, en orden, la primera vez:

| Prueba                                                               | Resultado esperado                                  |
| -------------------------------------------------------------------- | --------------------------------------------------- |
| `/reload` en la TUI                                                  | Lista las 11 skills y los 6 agentes                 |
| Pedir a `release-reviewer` que edite un archivo                      | Se niega (permiso `edit: deny`)                     |
| Pedir `git push` desde `builder`                                     | Bloqueado                                           |
| Pedir a `builder` que lea `../Roleito`                               | Bloqueado (`external_directory: deny`)              |
| Lanzar una tarea trivial y darle 3 vueltas                           | Al agotar `steps`, resume en texto en vez de seguir |
| Pedir a `security` un audit de un archivo con un secreto hardcodeado | Lo reporta con archivo:línea                        |
