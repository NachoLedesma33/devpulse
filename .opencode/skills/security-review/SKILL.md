---
name: security-review
description: Secretos, auth, SSRF, XSS, CSRF y dependencias. Usar antes de cerrar una fase o un endpoint, o al tocar auth/collectors/notifications.
---

# Security review

## Checklist

1. **Secretos**: ninguna variable sensible se importa en un Client Component ni se
   serializa al cliente. `src/config/env.ts` es `server-only`.
2. **SSRF**: el cliente HTTP valida la IP resuelta (no solo el hostname), bloquea
   privadas/link-local, allowlist por fuente, sin redirecciones fuera de la allowlist.
3. **XSS**: ningún HTML externo llega a `dangerouslySetInnerHTML` sin sanitizar.
4. **Auth**: admin y cron validan en el servidor con comparación en tiempo constante
   (`timingSafeEqual`). Cookies firmadas HttpOnly (ADR-006).
5. **CSRF**: mutaciones admin por `POST` con token y `Origin` verificado.
6. **Errores**: ninguna respuesta filtra stack, SQL ni variables de entorno.
7. **Deps**: sin vulnerabilidades altas/críticas y sin dependencias sin uso.

## Formato de salida

- Hallazgos por severidad con `archivo:línea` y el fix mínimo.
- Si no hay hallazgos: una línea diciéndolo.

## Límites

- Read-only: reporta, no edita.
- No decide prioridad de producto.
