---
name: web-quality
description: Metadata, SEO, headers de seguridad, caché y presupuesto de bundle. Usar al tocar layout, metadata, next.config o performance.
---

# Web quality

## Reglas

1. Metadata por ruta con la API `metadata`/`generateMetadata` de Next; título y descripción
   reales, sin duplicar el `h1`.
2. Headers de seguridad centralizados en `next.config.ts`: CSP, HSTS, X-Content-Type-Options,
   X-Frame-Options, Referrer-Policy, Permissions-Policy; `poweredByHeader: false`.
3. CSP sin `unsafe-inline` salvo deuda declarada (hasta F10 con nonce).
4. Estrategia de caché explícita por ruta: estática, revalidate o dinámica. Nada implícito.
5. Presupuesto de bundle: no sumar JS de cliente si no hay interactividad. Justificar cada
   dependencia de cliente.
6. Un e2e verifica los headers y que no haya errores de consola (la CSP no rompe hidratación).

## Formato de salida

- Ruta/archivo afectado + decisión de caché + evidencia de headers (curl o test).

## Límites

- No decide diseño visual (eso es `ui-design-system`).
- No define esquema de datos.
