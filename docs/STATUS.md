# DevPulse — Estado por fase

Se actualiza al cerrar cada fase. Una fase cerrada puede volver a "en curso" si `main` se rompe.

| Fase                              | Estado         | Evidencia                                                                                                                                                                                    | Cierre     |
| --------------------------------- | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| F0 — Arquitectura y esqueleto     | ✅ cerrada     | F0-01..F0-13 verdes; gate `verify`+`e2e`+`build`+headers OK                                                                                                                                  | 2026-12-07 |
| F1 — Fundamentos de datos         | ✅ cerrada     | F1-01..F1-10 verdes; esquema+migración, seed, SourceManager, AdapterRegistry, retención (política+cleanup transaccional), repos de lectura; `verify` verde (40 tests, `test:int` incluye DB) | 2026-12-08 |
| F2 — Recolección                  | 🟡 en curso    | F2-01 HTTP+SSRF; F2-02 BaseAdapter+normalizador; F2-03 GitHub releases; F2-04 RSS/Atom (fechas UTC, ítem sin fecha); F2-05 HTML genérico (selectores declarativos, nunca texto completo)                    | —          |
| F3 — Change detection             | ⬜ no iniciada | —                                                                                                                                                                                            | —          |
| F4 — Dashboard y UI               | ⬜ no iniciada | —                                                                                                                                                                                            | —          |
| F5 — Model tracker                | ⬜ no iniciada | —                                                                                                                                                                                            | —          |
| F6 — Release tracker              | ⬜ no iniciada | —                                                                                                                                                                                            | —          |
| F7 — Email y resúmenes            | ⬜ no iniciada | —                                                                                                                                                                                            | —          |
| F8 — Automatización               | ⬜ no iniciada | —                                                                                                                                                                                            | —          |
| F9 — Intelligence engine          | ⬜ no iniciada | —                                                                                                                                                                                            | —          |
| F10 — Seguridad, SEO, performance | ⬜ no iniciada | —                                                                                                                                                                                            | —          |

Leyenda: ⬜ no iniciada · 🟡 en curso · ✅ cerrada · ⛔ bloqueada

## Decisiones abiertas

- Cuota real de Turso al momento de crear la base (ADR-002, se cierra en F1).
- Intervalo final de recolección: 15 vs. 30 vs. 60 min, según duración medida (ADR-003, se cierra en F8).
- Fuentes que pasan el gate `curl` de §5.2 del SDD (se cierra en F2).
