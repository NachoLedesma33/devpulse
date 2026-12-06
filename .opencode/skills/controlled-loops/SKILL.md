---
name: controlled-loops
description: Presupuesto de pasos, criterios de detención, evidencia y handoff. Usar al inicio de cada tarea para no entrar en bucles ni declarar victoria sin pruebas.
---

# Controlled loops

## Presupuesto por tipo de tarea

| Tipo                       | steps | Reintentos | Duración objetivo |
| -------------------------- | ----- | ---------- | ----------------- |
| Documentación / ADR        | 6     | 1          | 10 min            |
| Adaptador nuevo            | 20    | 2          | 30 min            |
| Corrección de bug con test | 16    | 2          | 25 min            |
| Componente de UI           | 18    | 2          | 30 min            |
| Revisión (read-only)       | 8     | 1          | 10 min            |

## Checklist de detención (antes de cada iteración)

Detenerse y reportar `BLOQUEADO` si cualquiera es verdadero:

- [ ] El mismo comando falló dos veces con el mismo mensaje.
- [ ] Toqué el mismo archivo tres veces sin que un test cambie de estado.
- [ ] Estoy por cambiar un test para que pase.
- [ ] Estoy por deshabilitar un check, un lint o un `skip`.
- [ ] Estoy por agregar una dependencia que no estaba en el plan.
- [ ] Necesito tocar archivos fuera del alcance de la tarjeta.
- [ ] No puedo verificar una afirmación con un comando.
- [ ] El diff supera 250 líneas.

## Reporte de bloqueo (formato fijo)

```
BLOQUEADO — F<n>-<nn>
Intenté: <qué>
Falló: <error exacto, sin inventar>
Evidencia: <comando + salida>
Hipótesis descartadas: <1-3>
Necesito: <decisión humana | cambio de alcance | acceso a X>
```

## Ciclo

Leer tarjeta + ADR → test que falla → mínimo que pasa → `npm run verify` →
si falla, corregir (máx 2) o BLOQUEADO → commit → CI → review → siguiente.

## Límites

- No mide tiempo real; el reloj lo controla el humano y CI.
- No decide producto.
