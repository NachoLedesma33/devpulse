# Runbook — DevPulse

Qué hacer cuando algo se rompe. Verificado el **2026-12-10** contra el código actual.
Comandos pensados para la raíz del repo. Nada acá toca datos sin backup previo.

## 0. Mapa rápido

| Variable                                  | Para qué                             | Si falta o caduca                                           |
| ----------------------------------------- | ------------------------------------ | ----------------------------------------------------------- |
| `TURSO_DATABASE_URL` / `TURSO_AUTH_TOKEN` | Base libSQL/Turso                    | La app y los scripts fallan al abrir la DB (§3)             |
| `GITHUB_TOKEN`                            | Releases/changelogs de GitHub        | Solo fallan fuentes `github_release` con 401/403 (§2)       |
| `CRON_SECRET`                             | `POST /api/cron/collect`             | 401 en el endpoint cron (§1)                                |
| `ADMIN_SECRET`                            | Firma de sesión admin (HMAC)         | Login responde 503; rotarlo expulsa todas las sesiones (§4) |
| `ADMIN_PASSWORD_HASH`                     | Hash scrypt de la contraseña admin   | Login responde 503 (§4)                                     |
| `SMTP_APP_PASSWORD`                       | App password de Gmail (requiere 2FA) | No llegan emails; filas `notifications` con error (§2)      |

Comandos de diagnóstico (todos locales):

```bash
npm run db:inspect        # conteos + últimos snapshots
npm run collect           # corrida completa (o: npm run collect -- --source <id>)
npm run db:backup -- <archivo.json>
npm run audit:secrets
npm run verify            # format + lint + typecheck + unit + build
```

## 1. El cron / la colección no corre o falla

Síntomas: no aparecen cambios nuevos, `npm run collect` sale con código 1, o la
salida muestra `ERROR [<errorCode>]` por fuente.

1. **¿La corrida llega a la DB?** `npm run db:inspect`: si `snapshots` no crece y
   los `capturedAt` son viejos, la colección no está llegando (no es problema de UI).
   La tabla `runs` guarda una fila por corrida/fuente con `status`, `error_code` y
   `error_message`: es el primer lugar para mirar el error real.
2. **Repetir a mano, fuente por fuente:** `npm run collect -- --source <id>` aísla
   la fuente mala del resto.
3. **`Slot bloqueado: otra corrida en progreso`** → hay un lock activo en
   `.tmp/locks/collect:<slot>.lock` (slot = media hora). Esperar al slot siguiente;
   no borrar el lock de una corrida viva.
4. **401 en `POST /api/cron/collect`** → el header `Authorization: Bearer <CRON_SECRET>`
   no coincide con `CRON_SECRET` del entorno (comparación en tiempo constante;
   sin `CRON_SECRET` definida el endpoint responde **503**, nunca acepta por fallback).
   Ojo: ese endpoint **solo valida el secreto**; la colección real corre con
   `npm run collect`, programada en `.github/workflows/collect.yml` (cada 30 min
   contra Turso; secrets `TURSO_DATABASE_URL` y `TURSO_AUTH_TOKEN` en el repo, y
   `GITHUB_TOKEN` automático de Actions). Corridas visibles en la pestaña Actions;
   `workflow_dispatch` permite dispararla a mano.
5. **Todas las fuentes en ERROR a la vez** → no es una fuente: revisar red/DNS de
   salida y `GITHUB_TOKEN` (§2), o la DB (§3).
6. **Una fuente no trae nada y el resto sí** → origen caído o URL/reglas cambiadas
   en esa fuente; el error queda en `runs.error_message` de esa fuente.

## 2. Un token caducó o fue revocado

Patrón: falla **solo el subsistema** que usa ese token; el resto sigue.

| Síntoma                                 | Token probable      | Arreglo                                                                         |
| --------------------------------------- | ------------------- | ------------------------------------------------------------------------------- |
| Fuentes `github_release` con 401/403    | `GITHUB_TOKEN`      | PAT fine-grained nuevo, solo lectura de repos públicos, sin scopes de escritura |
| Todo lo que toca Turso falla            | `TURSO_AUTH_TOKEN`  | Token nuevo desde el dashboard de Turso (§3)                                    |
| No llegan emails, `notifications.error` | `SMTP_APP_PASSWORD` | App password nueva en la cuenta de Google (se revoca sola al cambiar clave/2FA) |
| Cron 401 siempre                        | `CRON_SECRET`       | Generar otro: `openssl rand -hex 32`                                            |

Procedimiento de rotación (aplica a cualquiera):

1. Generar el secreto nuevo en el proveedor (nunca reutilizar uno filtrado).
2. Reemplazarlo en `.env.local` y en las variables del entorno de producción (Vercel).
3. Disparar la acción que lo usa (`npm run collect`, un email de prueba, el POST cron)
   y confirmar en `runs`/`notifications` que el error desapareció.
4. Revocar el viejo en el proveedor.
5. Si pudo haberse filtrado al repo: `npm run audit:secrets` debe dar 0 hallazgos.

## 3. La DB no responde

Síntomas: errores libSQL en scripts y app, o `TURSO_DATABASE_URL no está definida`.

1. **Aislar config vs. servicio:** `npm run db:inspect` abre la DB igual que la app
   (y corre migraciones). Si falla ahí, es conexión/config, no la aplicación.
2. **Revisar el entorno:** `TURSO_DATABASE_URL` presente y con forma `libsql://…`
   (prod) o `file:./.tmp/dev.db` (local; el directorio `.tmp/` lo crea el script).
   `TURSO_AUTH_TOKEN` presente en prod.
3. **Revisar Turso:** estado del servicio y cuota del plan. Un error de autenticación
   persistente suele ser token revocado (§2), no caída.
4. **Recuperar desde backup:**
   - Si la DB responde aunque sea parcial: `npm run db:backup -- rescate-<fecha>.json`
     **antes** de tocar nada.
   - Estado sano: `npm run db:backup -- <archivo.json>` (el archivo trae `exportedAt`).
   - Restaurar: `npm run db:restore -- <archivo.json> --force`.
     ⚠️ **Destructivo:** borra todas las tablas y las reemplaza por el contenido del
     archivo, en una transacción. Confirmar archivo y fecha antes de correrlo.
   - Después: `npm run db:inspect` y comparar conteos con los esperados.
5. **DB remota muerta:** crear una base Turso nueva → `npm run db:migrate` → restore
   del backup → repuntar `TURSO_DATABASE_URL`/`TURSO_AUTH_TOKEN` en producción.
6. Migraciones nunca destructivas sin respaldo verificado (SDD §): backup primero,
   migración después.

## 4. Se perdió la contraseña admin

No hay flujo de reset: el login compara contra `ADMIN_PASSWORD_HASH` (scrypt),
guardado en variable de entorno. Sin `ADMIN_SECRET` o sin `ADMIN_PASSWORD_HASH`,
el login responde **503**. Con 5 fallos en 15 min responde **429** (`Retry-After`).

Procedimiento verificado el 2026-12-10 (genera un hash nuevo para una contraseña nueva):

1. Crear `.tmp/hash-admin.ts` con este contenido:

   ```ts
   import { hashPassword } from "../src/lib/security/admin-auth.ts";

   void (async () => {
     console.log(await hashPassword(process.env.ADMPW ?? ""));
   })();
   ```

2. Generar el hash (PowerShell):

   ```powershell
   $env:ADMPW = '<nueva-password>'
   npx tsx .tmp/hash-admin.ts
   ```

   En bash: `ADMPW='<nueva-password>' npx tsx .tmp/hash-admin.ts`
   Salida: `scrypt:<saltHex>:<hashHex>`.

3. Poner ese valor en `ADMIN_PASSWORD_HASH` (`.env.local` y variables de producción).
4. Borrar `.tmp/hash-admin.ts` y limpiar la variable (`Remove-Item Env:ADMPW` / `unset ADMPW`).
   La contraseña en claro nunca queda en el repo.
5. Probar login en `/admin/login`.

Notas:

- Cambiar la contraseña **no** invalida sesiones ya iniciadas (TTL 8 h). Para expulsar
  a todo el mundo: rotar `ADMIN_SECRET` (`openssl rand -base64 48`, mínimo 32 caracteres);
  las firmas viejas dejan de validar al instante.
- `npx tsx -e` con comillas se rompe en PowerShell 5.1 y el `await` top-level no va
  en `.ts` común (el paquete no es `type: module`): por eso el archivo temporal con IIFE.

## 5. Verificaciones rápidas de salud

| Comando / chequeo                                   | Esperado                                         |
| --------------------------------------------------- | ------------------------------------------------ |
| `npm run verify`                                    | Todo verde                                       |
| `npm run audit:secrets`                             | 0 hallazgos                                      |
| `npm audit --omit=dev`                              | 0 vulnerabilities                                |
| `npm run db:inspect`                                | Conteos > 0, snapshots recientes                 |
| `POST /api/cron/collect` sin header                 | 401                                              |
| `POST /api/cron/collect` con `Bearer <CRON_SECRET>` | 200 `{"status":"ok",...}`                        |
| `GET /`                                             | 200                                              |
| Solapas Security / Actions en GitHub                | CodeQL, audit, CI en verde; Dependabot corriendo |

## 6. Reglas duras

- Secretos: nunca en el repo ni en archivos versionados. Si uno se filtra, se rota
  (§2) y se audita con `npm run audit:secrets`.
- Restore es destructivo por diseño: backup de rescate primero, restore después.
- Nada de editar tablas a mano en producción sin backup previo.
- Este runbook quedó corto si un síntoma no matchea ningún error conocido en `runs`:
  agregar la fila con síntoma, causa y arreglo antes de cerrar el incidente.
