# Backlog - Modelos y UI

Guardado: 2026-12-22 (ideas pendientes; no priorizadas).

## 2) Catálogo/modelos/comparaciones (más detalle + fuentes)

### Datos que faltan hoy

- Max output tokens en UI (ya existe en payload/capabilities en algunos casos).
- Capacidades: tool/function calling, visión, audio/video input/output, reasoning, JSON/schema/structured output, prompt caching.
- Límites/precio extra: precio cache/batch, tiered pricing (>200k), rate limits (si fuente lo publica).
- Metadata: fecha release/last_updated/cutoff/deprecación, docs/API id por proveedor.
- Historial: gráfico precio/contexto, diff campo-a-campo legible, "cambió hace X".

### Fuente nueva recomendada (potente, machine-readable)

- **LiteLLM `model_prices_and_context_window.json`** (BerriAI/litellm, GitHub raw JSON, sin auth).
  - Pros: cobertura multi-proveedor; schema rico (input/output/cache/reasoning/audio/image costs, `max_input_tokens`/`max_output_tokens`, `supports_function_calling/vision/reasoning/response_schema/prompt_caching`, deprecation, mode/provider). Actualizado frecuente.
  - Uso: fuente base para capacidades/precios/contexto; reconciliar con OpenRouter/OpenCode por `canonical_id`/nombre.
  - Riesgo: validar licencia/atribución; no asumir campos ausentes = false sin regla.

### Complementos

- **Artificial Analysis Data API** (benchmarks calidad/coding, latencia/TTFT/throughput, disponibilidad, precios; API key/MCP) para comparaciones de rendimiento real.
- Mantener OpenRouter + OpenCode Zen/Go; sumar LiteLLM como fuente adicional (adapter `model_catalog` o nuevo adapter) + mapeo IDs.

## 3) Mejoras UI

### /models

- Filtros: capacidad (tools/vision/reasoning/audio), modalidad, catálogo, proveedor; ordenar por precio/contexto/reciente/más cambiado.
- Badges: nuevo / cambió / deprecado / retirado / posible retiro.
- Vista tabla (densa) + cards; columnas colapsables.

### /models/[id]

- Ficha "spec sheet": capabilities + límites + precios (incl. cache si hay) + IDs/API.
- Sparkline historial precio/contexto; tabla de cambios campo-a-campo con antes/después.
- Links a doc/fuente/proveedor; copiar ID.

### /models/compare

- Más filas: max output, capacidades, release/deprecación, cache price, modality.
- Resaltar diferencias; sticky header/primera columna en mobile; compartir URL.

### Global

- "Última actualización/fuente" visible; empty states con CTA.
- Responsive tablas (scroll + columnas colapsables); a11y/teclado en comparador.
