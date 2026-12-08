import type { Db } from "./client";
import { platforms, sources, type NewPlatform, type NewSource } from "./schema";

/**
 * Catálogo estable de plataformas/proveedores (SN source: SDD §7/§8).
 * Fuentes `enabled: true` = pasaron el gate `curl` real de F2 (2026-12-08):
 *   - opencode-releases  → GET api.github.com/sst/opencode/releases   200, JSON `tag_name` (v2.4.6)
 *   - opencode-changelog → GET opencode.ai/changelog.xml              200, RSS `application/rss+xml` (v2.4.6, 30 ítems)
 *   - ollama-releases    → GET api.github.com/ollama/ollama/releases  200, JSON `tag_name`
 * `enabled: false` = pendiente (ver comentario en la fuente).
 */
export const PLATFORM_SEEDS: NewPlatform[] = [
  {
    id: "opencode",
    name: "OpenCode",
    kind: "product",
    homepageUrl: "https://opencode.ai",
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    kind: "aggregator",
    homepageUrl: "https://openrouter.ai",
  },
  {
    id: "ollama",
    name: "Ollama",
    kind: "runtime",
    homepageUrl: "https://ollama.com",
  },
  {
    id: "anthropic",
    name: "Anthropic",
    kind: "provider",
    homepageUrl: "https://www.anthropic.com",
  },
  {
    id: "openai",
    name: "OpenAI",
    kind: "provider",
    homepageUrl: "https://openai.com",
  },
  {
    id: "cursor",
    name: "Cursor",
    kind: "product",
    homepageUrl: "https://cursor.com",
  },
  {
    id: "windsurf",
    name: "Windsurf",
    kind: "product",
    homepageUrl: "https://windsurf.com",
  },
];

export const SOURCE_SEEDS: NewSource[] = [
  {
    id: "opencode-releases",
    platformId: "opencode",
    kind: "github_release",
    url: "https://api.github.com/repos/sst/opencode/releases",
    intervalMinutes: 30,
    enabled: true,
  },
  {
    id: "opencode-changelog",
    platformId: "opencode",
    kind: "rss",
    url: "https://opencode.ai/changelog.xml",
    intervalMinutes: 30,
    enabled: true,
  },
  {
    id: "ollama-releases",
    platformId: "ollama",
    kind: "github_release",
    url: "https://api.github.com/repos/ollama/ollama/releases",
    intervalMinutes: 30,
    enabled: true,
  },
  {
    // Gate OK (JSON `data[].pricing`); adaptador `model_catalog` aún pendiente (F2-06 fuente).
    id: "openrouter-models",
    platformId: "openrouter",
    kind: "model_catalog",
    url: "https://openrouter.ai/api/v1/models",
    intervalMinutes: 30,
    enabled: false,
  },
];

/**
 * Fuentes pendientes de gate/adaptador (documentadas, no insertadas):
 *   - OpenCode Zen: catálogo JS-only → postergado (SDD §5.2).
 *   - Cursor / Windsurf / Claude Code / Codex: changelog HTML/RSS sin gate verificado.
 *   - OpenRouter modelos: gate curl OK, falta adaptador `model_catalog`
 *     (cuando exista, quitar `enabled:false` arriba).
 */

/**
 * Inserta el catálogo de plataformas + fuentes. Idempotente: correrlo
 * dos veces deja exactamente los mismos registros (conflicto por `id`).
 */
export async function seedCatalog(db: Db): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.insert(platforms).values(PLATFORM_SEEDS).onConflictDoNothing();
    await tx.insert(sources).values(SOURCE_SEEDS).onConflictDoNothing();
  });
}
