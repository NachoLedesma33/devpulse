import type { ReleaseChannel } from "@/lib/db/schema";

import { BaseAdapter, type AdapterConfig } from "../base-adapter";
import { toEpochMs } from "../normalizer";
import type { FetchContext, NormalizedDraft, RawDocument } from "../types";

/** Allowlist para el cliente HTTP del core al recolectar esta fuente. */
export const GITHUB_RELEASES_ALLOWLIST = ["api.github.com"] as const;

interface GithubRelease {
  tag_name?: string;
  name?: string | null;
  body?: string | null;
  published_at?: string | null;
  html_url?: string | null;
  prerelease?: boolean;
  draft?: boolean;
}

export interface GithubReleaseAdapterConfig extends AdapterConfig {
  /** Canal de release (tabla `releases`); por defecto `cli`. */
  channel?: ReleaseChannel;
}

/**
 * Adaptador de releases de GitHub (F2-03).
 *
 * La API devuelve un array de releases; cada release es un `RawDocument`
 * independiente (una entidad/snapshot por versión). Parseo determinista:
 * el orden del array se conserva y entradas sin `tag_name` se descartan.
 */
export class GithubReleaseAdapter extends BaseAdapter {
  private readonly channel: ReleaseChannel;

  constructor(config: GithubReleaseAdapterConfig) {
    super(config);
    this.channel = config.channel ?? "cli";
  }

  override async fetch(ctx: FetchContext): Promise<RawDocument[]> {
    const res = await ctx.fetch(this.url);
    if (res.status < 200 || res.status >= 300) {
      return [];
    }
    if (res.truncated) {
      // Un JSON truncado explota en el parse con un SyntaxError opaco y,
      // peor, una lista parcial dropearía releases en silencio.
      const error = new Error("Respuesta de releases truncada por maxBytes");
      error.name = "TruncatedResponse";
      throw error;
    }

    const parsed = JSON.parse(res.body) as unknown;
    const items = Array.isArray(parsed) ? parsed : [parsed];
    const fetchedAt = ctx.now.getTime();

    return items
      .filter((item): item is GithubRelease => {
        const tag = (item as GithubRelease | null)?.tag_name;
        return typeof tag === "string" && tag.trim().length > 0;
      })
      .map((release) => ({
        url: res.url,
        status: res.status,
        headers: res.headers,
        body: JSON.stringify(release),
        fetchedAt,
      }));
  }

  protected toNormalized(doc: RawDocument): NormalizedDraft {
    const release = JSON.parse(doc.body) as GithubRelease;
    const tag = (release.tag_name ?? "").trim();
    // Codex versiona como `rust-v0.177.1`: se conserva solo el número.
    const version = tag.replace(/^[a-z]+-v/i, "v").replace(/^v/i, "");
    return {
      entityType: "release",
      externalKey: version || tag,
      canonicalUrl: release.html_url ?? undefined,
      title: (release.name ?? "").trim() || tag,
      summary: release.body?.trim() || undefined,
      publishedAt: toEpochMs(release.published_at),
      fields: {
        version: version || tag,
        channel: this.channel,
        prerelease: Boolean(release.prerelease),
        draft: Boolean(release.draft),
      },
    };
  }
}
