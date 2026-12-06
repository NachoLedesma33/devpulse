# DevPulse — Estado por fase

Se actualiza al cerrar cada fase. Una fase cerrada puede volver a "en curso" si `main` se rompe.

| Fase                              | Estado         | Evidencia                                                                     | Cierre |
| --------------------------------- | -------------- | ----------------------------------------------------------------------------- | ------ |
| F0 — Arquitectura y esqueleto     | 🟡 en curso    | F0-01..F0-05 y F0-11 verdes (CI+protection); F0-03 shadcn/ui, Lucide y Motion | —      |
| F1 — Fundamentos de datos         | ⬜ no iniciada | —                                                                             | —      |
| F2 — Recolección                  | ⬜ no iniciada | —                                                                             | —      |
| F3 — Change detection             | ⬜ no iniciada | —                                                                             | —      |
| F4 — Dashboard y UI               | ⬜ no iniciada | —                                                                             | —      |
| F5 — Model tracker                | ⬜ no iniciada | —                                                                             | —      |
| F6 — Release tracker              | ⬜ no iniciada | —                                                                             | —      |
| F7 — Email y resúmenes            | ⬜ no iniciada | —                                                                             | —      |
| F8 — Automatización               | ⬜ no iniciada | —                                                                             | —      |
| F9 — Intelligence engine          | ⬜ no iniciada | —                                                                             | —      |
| F10 — Seguridad, SEO, performance | ⬜ no iniciada | —                                                                             | —      |

Leyenda: ⬜ no iniciada · 🟡 en curso · ✅ cerrada · ⛔ bloqueada

## Decisiones abiertas

- Cuota real de Turso al momento de crear la base (ADR-002, se cierra en F1).
- Intervalo final de recolección: 15 vs. 30 vs. 60 min, según duración medida (ADR-003, se cierra en F8).
- Fuentes que pasan el gate `curl` de §5.2 del SDD (se cierra en F2).
