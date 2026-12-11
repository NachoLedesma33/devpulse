# DevPulse — CI y Quality Gates

Regla fundante: **el CI es la autoridad**. El agente propone, el pipeline dispone. Una fase del roadmap no se cierra con checks rojos, y no hay excepción "porque es un proyecto personal".

---

## 1. Pipeline

```
PR abierto
  ├─ quality      format · lint · typecheck · unit+coverage · build
  ├─ integration  migración libSQL · repositorios · retención · cron handlers
  ├─ e2e          build + Playwright (chromium) + axe
  ├─ security     npm audit · dependency-review · secret scan
  └─ lighthouse   perf/a11y/seo/best-practices (solo push a main y PRs de UI)

Todo verde → merge permitido
Cualquier rojo → merge bloqueado y roadmap detenido
```

Jobs independientes en paralelo (wall clock menor), pero `e2e` y `lighthouse` dependen de que `quality` pase, para no gastar minutos en código que no compila.

---

## 2. `.github/workflows/ci.yml`

```yaml
name: CI

on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read

concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true

env:
  NEXT_TELEMETRY_DISABLED: "1"

jobs:
  quality:
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm run format:check
      - run: npm run lint
      - run: npm run typecheck
      - run: npm run test:unit -- --coverage
      - run: npm run build
      - uses: actions/upload-artifact@v4
        if: always()
        with:
          name: coverage
          path: coverage/
          retention-days: 7

  integration:
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - name: Migrar base temporal
        env:
          TURSO_DATABASE_URL: file:./.tmp/ci.db
          TURSO_AUTH_TOKEN: ""
        run: |
          mkdir -p .tmp
          npm run db:migrate
      - name: Integration tests
        env:
          TURSO_DATABASE_URL: file:./.tmp/ci.db
          TURSO_AUTH_TOKEN: ""
          CRON_SECRET: ci-only-secret
          ADMIN_SECRET: ci-only-admin-secret
        run: npm run test:int

  e2e:
    needs: quality
    runs-on: ubuntu-latest
    timeout-minutes: 25
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npx playwright install --with-deps chromium
      - name: Build
        env:
          TURSO_DATABASE_URL: file:./.tmp/e2e.db
          TURSO_AUTH_TOKEN: ""
        run: |
          mkdir -p .tmp
          npm run db:migrate
          npm run build
      - name: E2E
        env:
          TURSO_DATABASE_URL: file:./.tmp/e2e.db
          TURSO_AUTH_TOKEN: ""
          CRON_SECRET: ci-only-secret
          ADMIN_SECRET: ci-only-admin-secret
        run: npm run test:e2e
      - uses: actions/upload-artifact@v4
        if: failure()
        with:
          name: playwright-report
          path: playwright-report/
          retention-days: 7

  security:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - name: Vulnerabilidades altas/críticas
        run: npm audit --audit-level=high
      - name: Secretos en el árbol
        uses: gitleaks/gitleaks-action@v2
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}

  dependency-review:
    if: github.event_name == 'pull_request'
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - uses: actions/checkout@v4
      - uses: actions/dependency-review-action@v4
        with:
          fail-on-severity: high

  lighthouse:
    needs: quality
    if: github.event_name == 'push' && github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - name: Build
        run: npm run build
      - name: Lighthouse CI
        env:
          TURSO_DATABASE_URL: file:./.tmp/lh.db
          TURSO_AUTH_TOKEN: ""
          # la app debe poder arrancar sin SMTP para medir
          SMTP_USER: ""
          SMTP_APP_PASSWORD: ""
        run: |
          mkdir -p .tmp
          npm run db:migrate
          npx @lhci/cli autorun
      - uses: actions/upload-artifact@v4
        if: always()
        with:
          name: lighthouse
          path: .lighthouseci/
          retention-days: 7
```

Notas:

- `actions/*` con tag mayor por ahora; en F10-10 se fijan a SHA con comentario de versión (ADR de supply chain).
- `gitleaks-action` es gratis para repos personales; si el repo pasa a organización, requiere licencia o se reemplaza por `trufflehog`.
- `npm audit --audit-level=high` falla ante vulns altas o críticas: es una decisión, no un reporte.
- El e2e corre contra `next build && next start` (config de Playwright), nunca contra `next dev`: el dev server oculta problemas de bundle.

---

## 3. `.github/workflows/collect.yml`

```yaml
name: Collect

on:
  schedule:
    - cron: "*/30 * * * *"
  workflow_dispatch:
    inputs:
      source:
        description: "Fuente específica (vacío = todas)"
        required: false

permissions:
  contents: read

concurrency:
  group: collect
  cancel-in-progress: false # nunca cortar una recolección a mitad

jobs:
  collect:
    runs-on: ubuntu-latest
    timeout-minutes: 3
    steps:
      - name: Disparar recolección
        env:
          CRON_SECRET: ${{ secrets.CRON_SECRET }}
          BASE_URL: ${{ vars.DEV_PULSE_BASE_URL }}
        run: |
          set -euo pipefail
          body='{}'
          if [ -n "${{ inputs.source }}" ]; then
            body=$(printf '{"source":"%s"}' "${{ inputs.source }}")
          fi
          for attempt in 1 2 3; do
            code=$(curl -sS -o response.json -w '%{http_code}' \
              --max-time 60 \
              -X POST "$BASE_URL/api/cron/collect" \
              -H "Authorization: Bearer $CRON_SECRET" \
              -H "Content-Type: application/json" \
              -d "$body") || code=000
            echo "intento $attempt → HTTP $code"
            if [ "$code" = "200" ]; then
              cat response.json
              exit 0
            fi
            sleep $((attempt * 10))
          done
          echo "recolección falló tras 3 intentos"
          exit 1
```

Reglas de este workflow:

- **Nunca** imprime el secreto (no `set -x`, no `echo $CRON_SECRET`).
- `concurrency` sin cancelación: dos recolecciones pisadas son peores que una atrasada.
- 3 intentos con backoff 10/20 s. El endpoint es idempotente por `slot_key`, así que los reintentos no duplican.
- `timeout-minutes: 3` acota el costo y detecta cuelgues.
- Requiere `DEV_PULSE_BASE_URL` como _variable_ de repo (no secreto) y `CRON_SECRET` como secreto.

**Presupuesto (ADR-003):** 30 min ⇒ 1.440 corridas/mes. A 0,5 min por corrida ≈ 720 min ≈ US$4,32 del plan gratuito de GitHub (US$12 ≈ 2.000 min). El resto queda para CI. Si el repo se hace público, los runners estándar son gratis e ilimitados.

**Riesgo asumido y mitigado:** GitHub desactiva los workflows programados tras 60 días sin actividad en repos públicos, y puede demorar corridas en horas pico. Mitigación: el mantenimiento diario detecta `last_success_at` viejo y el dashboard muestra "última recolección hace X h".

---

## 4. `.github/workflows/security.yml`

```yaml
name: Security

on:
  push:
    branches: [main]
  pull_request:
  schedule:
    - cron: "0 6 * * 1"

permissions:
  contents: read

jobs:
  codeql:
    runs-on: ubuntu-latest
    timeout-minutes: 20
    permissions:
      contents: read
      security-events: write
    steps:
      - uses: actions/checkout@v4
      - uses: github/codeql-action/init@v3
        with:
          languages: javascript-typescript
      - uses: github/codeql-action/analyze@v3

  audit:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm audit --audit-level=moderate --omit=dev
```

CodeQL cubre inyección, path traversal, SSRF mal usado y sanitización. `npm audit --omit=dev` con severidad `moderate` en el schedule semanal es más estricto que el gate de PR, porque las devDependencies no viajan a producción.

---

## 5. `dependabot.yml`

```yaml
version: 2
updates:
  - package-ecosystem: npm
    directory: /
    schedule:
      interval: weekly
      day: monday
      time: "09:00"
      timezone: America/Argentina/Cordoba
    open-pull-requests-limit: 5
    groups:
      minor-and-patch:
        applies-to: version-updates
        update-types: [minor, patch]
    versioning-strategy: increase
    labels: [deps]

  - package-ecosystem: github-actions
    directory: /
    schedule:
      interval: monthly
    labels: [deps, ci]
```

Regla: un PR de dependencias solo se mergea con CI verde y sin cambios de código propios. Si un minor rompe, se ancla la versión y se documenta el motivo en el PR.

---

## 6. `lighthouserc.json`

```json
{
  "ci": {
    "collect": {
      "startServerCommand": "npm run start",
      "startServerReadyPattern": "Ready",
      "url": ["http://localhost:3000/", "http://localhost:3000/feed"],
      "numberOfRuns": 3,
      "settings": { "preset": "desktop" }
    },
    "assert": {
      "assertions": {
        "categories:performance": ["error", { "minScore": 0.9 }],
        "categories:accessibility": ["error", { "minScore": 0.95 }],
        "categories:seo": ["error", { "minScore": 0.95 }],
        "categories:best-practices": ["error", { "minScore": 0.95 }],
        "cumulative-layout-shift": ["error", { "maxNumericValue": 0.1 }],
        "total-blocking-time": ["warn", { "maxNumericValue": 300 }]
      }
    },
    "upload": { "target": "temporary-public-storage" }
  }
}
```

Advertencia de honestidad: Lighthouse compara contra un entorno controlado. Si la medición se toma con la app vacía, no significa que el feed con 500 ítems esté bien. F10-06 debe medir con datos sembrados y anotar el número de ítems.

---

## 7. Métricas de aceptación

| Control                                                                       | Umbral                                    | Dónde se verifica               |
| ----------------------------------------------------------------------------- | ----------------------------------------- | ------------------------------- |
| TypeScript                                                                    | 0 errores                                 | `quality`                       |
| ESLint                                                                        | 0 errores (warnings permitidos, contados) | `quality`                       |
| Unit tests                                                                    | 100% passing                              | `quality`                       |
| Cobertura global                                                              | ≥ 80%                                     | `quality`                       |
| Cobertura `src/lib/engines/**`, `src/lib/retention/**`, `src/lib/security/**` | ≥ 90%                                     | `quality`                       |
| Integration                                                                   | 100% passing                              | `integration`                   |
| Build                                                                         | exit 0                                    | `quality`                       |
| E2E                                                                           | 100% passing, 0 flaky tolerados en main   | `e2e`                           |
| Vulnerabilidades high/critical                                                | 0                                         | `security`, `dependency-review` |
| Secretos en repo                                                              | 0                                         | `security`                      |
| Lighthouse                                                                    | ≥90/95/95/95                              | `lighthouse`                    |
| Duración de recolección                                                       | < 60 s promedio                           | `runs` en DB + log de Actions   |

`vitest.config.ts` debe declarar los umbrales para que no sean una promesa verbal:

```ts
coverage: {
  provider: 'v8',
  thresholds: {
    global: { lines: 80, functions: 80, branches: 75, statements: 80 },
    'src/lib/engines/**': { lines: 90, functions: 90, branches: 85 },
    'src/lib/retention/**': { lines: 90, functions: 90 },
    'src/lib/security/**': { lines: 90, functions: 90 },
  },
}
```

---

## 8. Protección de `main`

Configuración recomendada (ADR-009: un solo mantenedor ⇒ **0 approvals**):

```bash
gh api --method PUT repos/:owner/devpulse/branches/main/protection \
  -f 'required_status_checks[strict]=true' \
  -f 'required_status_checks[contexts][]=quality' \
  -f 'required_status_checks[contexts][]=integration' \
  -f 'required_status_checks[contexts][]=e2e' \
  -f 'required_status_checks[contexts][]=security' \
  -f 'required_status_checks[contexts][]=dependency-review' \
  -f 'enforce_admins=true' \
  -f 'required_pull_request_reviews[required_approving_review_count]=0' \
  -f 'restrictions=null' \
  -f 'allow_force_pushes=false' \
  -f 'allow_deletions=false'
```

Verificar después con `gh api repos/:owner/devpulse/branches/main/protection`.

Por qué `enforce_admins=true`: sin eso, el primer CI rojo a las 2 de la mañana se saltea "solo esta vez". Es exactamente el comportamiento que el gate existe para impedir.

Por qué 0 approvals: GitHub no permite aprobar el PR propio. Exigir 1 approval bloquearía todos los merges de un proyecto de una persona. La revisión real ocurre leyendo el diff y mirando los checks; el formulario no aporta.

---

## 9. Bloqueo del roadmap

Una fase se marca cerrada solo si se cumplen **todas**:

- [ ] Todos los IDs de la fase en `IMPLEMENTATION_PLAN.md` tienen evidencia en el PR.
- [ ] El gate de la fase se ejecutó y su salida está pegada.
- [ ] `main` está verde después del merge.
- [ ] Sin migraciones pendientes ni schema divergente (`drizzle-kit generate` no produce diff).
- [ ] Documentación afectada actualizada (`SDD`, `DECISIONS`, `IMPLEMENTATION_PLAN`).
- [ ] Sin `TODO` nuevos sin tarea asociada.
- [ ] `release-reviewer` dio APROBADO.

Estado en `docs/STATUS.md` (una línea por fase):

```md
| Fase | Estado       | Evidencia           | Cierre     |
| ---- | ------------ | ------------------- | ---------- |
| F0   | ✅ cerrada   | CI #12 + gate F0    | 2026-12-06 |
| F1   | 🟡 en curso  | F1-01..F1-05 verdes | —          |
| F2   | ⛔ bloqueada | espera F1           | —          |
```

Si el CI de `main` se rompe después de cerrar una fase, la fase vuelve a "en curso". No se avanza con una base roja.

---

## 10. Checklist de producción (F10)

- [x] Login admin con cookie firmada, TTL y rate limit probados (2026-12-11: F10-01 en `tests/unit/admin-auth.test.ts` — HMAC-SHA256, TTL 8 h, 5 fallos/15 min; guardas en `tests/unit/admin-guard.test.ts`; UI en `tests/e2e/settings.spec.ts`).
- [x] `POST /api/cron/collect` rechaza sin secreto (401) y acepta con secreto (200) (2026-12-10: `tests/unit/cron-collect-route.test.ts` — 401 sin header/incorrecto/sin Bearer, 200 con Bearer correcto, 503 sin `CRON_SECRET`; sin fallback, comparación constante).
- [x] Dos invocaciones simultáneas: una procesa, la otra no duplica (2026-12-10: lock por slot con archivo `wx` en `scripts/lock.ts` + test `tests/unit/lock.test.ts`; segunda línea de defensa = idempotencia `(job, slotKey)` con índice único en `runs`).
- [x] Secretos: `grep` de patrones en repo y bundle del cliente ⇒ 0 (2026-12-11: F10-03 #45 — `scripts/audit-secrets.ts` + `tests/unit/secrets-audit.test.ts`; job `audit` de Security verde en CI).
- [x] SSRF: IP privada, metadata endpoint y redirección fuera de allowlist rechazadas (2026-12-11: `tests/unit/security-xss-ssrf.test.ts` + `tests/unit/http-client.test.ts` — privadas directas, DNS rebinding, redirect a 169.254.169.254, >5 redirects).
- [x] XSS: HTML externo sanitizado; test con `<img onerror>` (2026-12-11: `sanitizeExternalText` en `src/lib/security/external-content.ts`, aplicado por adaptadores RSS/HTML; suite F10-04 con handlers/script tags).
- [x] Headers de seguridad presentes (`curl -I`) (2026-12-11: `tests/e2e/home.spec.ts` «security headers are present» — CSP, HSTS, nosniff, DENY, referrer/permissions policy, sin `X-Powered-By`).
- [x] Metadata y sitemap correctos; admin con `noindex` (2026-12-11: `src/seo.ts` `PAGE_SEO`→sitemap + `tests/unit/seo.test.ts`; `/settings` y `/settings/login` con `noindex`, fuera de `PAGE_SEO` — F11-11).
- [x] Lighthouse con datos sembrados, umbrales cumplidos (2026-12-11: job `lighthouse` de CI verde en `main` con los budgets medidos en F10-06; corridas del 2026-12-10/11 en `main`).
- [x] Dependabot y CodeQL activos; 0 altas/críticas (2026-12-11: `.github/dependabot.yml` + `.github/workflows/security.yml`; workflows Security verdes en PRs y en `main`, `npm audit --omit=dev` sin hallazgos bloqueantes).
- [x] Backup export/restore probado y fechado (2026-12-10: round-trip archivo→archivo en `tests/unit/backup-restore.test.ts`; comandos `npm run db:backup -- <archivo>` y `npm run db:restore -- <archivo> --force`, ver `scripts/backup-restore.ts`).
- [x] Runbook escrito: cron caído, token caducado, DB caída, contraseña perdida (2026-12-10: `docs/RUNBOOK.md`, escenarios verificados contra el código; comando de hash admin probado).
- [x] Actions fijadas a SHA (2026-12-10: todos los `uses:` de `ci.yml` y `security.yml` con SHA completo + comentario de versión — checkout v7.0.1, setup-node v7.2.0, upload-artifact v7.0.2, codeql-action v4.39.6; Dependabot `github-actions` mantiene los pins).
- [x] Retención corriendo: registro de filas borradas en `runs` (2026-12-10, F11-10: `npm run db:retention` lee `retentionDays` de `settings` y corre `runRetention`; workflow semanal en `.github/workflows/retention.yml`; cada corrida queda en `runs` con `job=retention` y conteos por tabla en `items_fetched`/`changes_detected`).
