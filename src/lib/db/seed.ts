import type { Db } from "./client";
import { platforms, sources, type NewPlatform, type NewSource } from "./schema";

/**
 * Catálogo estable de plataformas/proveedores (SN source: SDD §7/§8).
 * `enabled: false` en las fuentes hasta que pasen el gate `curl` de F2.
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
    enabled: false,
  },
  {
    id: "ollama-releases",
    platformId: "ollama",
    kind: "github_release",
    url: "https://api.github.com/repos/ollama/ollama/releases",
    intervalMinutes: 30,
    enabled: false,
  },
  {
    id: "openrouter-models",
    platformId: "openrouter",
    kind: "model_catalog",
    url: "https://openrouter.ai/api/v1/models",
    intervalMinutes: 30,
    enabled: false,
  },
];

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
