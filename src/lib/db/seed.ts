import type { Db } from "./client";
import { platforms, sources, type NewPlatform, type NewSource } from "./schema";

/**
 * Catálogo estable de plataformas/proveedores (SN source: SDD §7/§8).
 * Fuentes `enabled: true` = pasaron el gate `curl` real de F2 (2026-12-08):
 *   - opencode-releases  → GET api.github.com/sst/opencode/releases   200, JSON `tag_name` (v2.4.6)
 *   - opencode-changelog → GET opencode.ai/changelog.xml              200, RSS `application/rss+xml` (v2.4.6, 30 ítems)
 *   - ollama-releases    → GET api.github.com/ollama/ollama/releases  200, JSON `tag_name`
 *   - claude-code-releases → GET api.github.com/anthropics/claude-code/releases 200, `tag_name` v2.x (gate 2026-12-11)
 *   - codex-releases     → GET api.github.com/openai/codex/releases     200, `tag_name` rust-v0.x (gate 2026-12-11); `per_page=5` porque cada release con assets pesa ~330 KB y 30 superan el cap de 2 MB
 *   - opencode-zen-models → GET opencode.ai/inference/v1/models          200, JSON `data[]` (gate 2026-12-12)
 *   - opencode-go-models  → GET opencode.ai/inference/go/v1/models       200, JSON `data[]` (gate 2026-12-12)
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
    id: "opencode-zen",
    name: "OpenCode Zen",
    kind: "aggregator",
    homepageUrl: "https://opencode.ai/docs/zen",
  },
  {
    id: "opencode-go",
    name: "OpenCode Go",
    kind: "aggregator",
    homepageUrl: "https://opencode.ai/docs/go",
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
    // F5-01: adaptador `model_catalog` con precios por millón y contexto.
    id: "openrouter-models",
    platformId: "openrouter",
    kind: "model_catalog",
    url: "https://openrouter.ai/api/v1/models",
    intervalMinutes: 30,
    enabled: true,
  },
  {
    // Plataforma propia: Zen y Go comparten ids de modelo y no deben
    // fusionar entidades ni marcarse retirados entre sí.
    id: "opencode-zen-models",
    platformId: "opencode-zen",
    kind: "model_catalog",
    url: "https://opencode.ai/inference/v1/models",
    intervalMinutes: 30,
    enabled: true,
  },
  {
    id: "opencode-go-models",
    platformId: "opencode-go",
    kind: "model_catalog",
    url: "https://opencode.ai/inference/go/v1/models",
    intervalMinutes: 30,
    enabled: true,
  },
  {
    id: "claude-code-releases",
    platformId: "anthropic",
    kind: "github_release",
    url: "https://api.github.com/repos/anthropics/claude-code/releases",
    intervalMinutes: 30,
    enabled: true,
  },
  {
    id: "codex-releases",
    platformId: "openai",
    kind: "github_release",
    url: "https://api.github.com/repos/openai/codex/releases?per_page=5",
    intervalMinutes: 30,
    enabled: true,
  },
];

/**
 * Fuentes pendientes de gate/adaptador (documentadas, no insertadas):
 *   - Cursor / Windsurf: changelog HTML/RSS sin gate verificado.
 *   - Gemini CLI (google-gemini/gemini-cli): gate OK pero publica nightlies
 *     diarios que encabezan el feed; falta decidir filtro de prereleases.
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
