# DevPulse — Estado por fase

Se actualiza al cerrar cada fase. Una fase cerrada puede volver a "en curso" si `main` se rompe.

| Fase                              | Estado         | Evidencia                                                                                                                        | Cierre     |
| --------------------------------- | -------------- | -------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| F0 — Arquitectura y esqueleto     | ✅ cerrada     | F0-01..F0-13 verdes; gate `verify`+`e2e`+`build`+headers OK                                                                      | 2026-12-07 |
| F1 — Fundamentos de datos         | 🟡 en curso    | F1-01/F0-06 cliente Drizzle+libSQL; F1-02/F1-03 esquema 11 tablas + migración + test; F1-04 seed idempotente plataformas+fuentes | —          |
| F2 — Recolección                  | ⬜ no iniciada | —                                                                                                                                | —          |
| F3 — Change detection             | ⬜ no iniciada | —                                                                                                                                | —          |
| F4 — Dashboard y UI               | ⬜ no iniciada | —                                                                                                                                | —          |
| F5 — Model tracker                | ⬜ no iniciada | —                                                                                                                                | —          |
| F6 — Release tracker              | ⬜ no iniciada | —                                                                                                                                | —          |
| F7 — Email y resúmenes            | ⬜ no iniciada | —                                                                                                                                | —          |
| F8 — Automatización               | ⬜ no iniciada | —                                                                                                                                | —          |
| F9 — Intelligence engine          | ⬜ no iniciada | —                                                                                                                                | —          |
| F10 — Seguridad, SEO, performance | ⬜ no iniciada | —                                                                                                                                | —          |

Leyenda: ⬜ no iniciada · 🟡 en curso · ✅ cerrada · ⛔ bloqueada

## Decisiones abiertas

- Cuota real de Turso al momento de crear la base (ADR-002, se cierra en F1).
- Intervalo final de recolección: 15 vs. 30 vs. 60 min, según duración medida (ADR-003, se cierra en F8).
- Fuentes que pasan el gate `curl` de §5.2 del SDD (se cierra en F2).
