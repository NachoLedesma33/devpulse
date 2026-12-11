// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createDb, type Db } from "@/lib/db/client";
import { platforms, sources } from "@/lib/db/schema";
import {
  evaluateSourceStaleness,
  reconcileSources,
  staleThresholdMs,
  STALE_MIN_MS,
} from "@/lib/reconciliation/stale";

const dir = mkdtempSync(join(tmpdir(), "devpulse-reconcile-"));
const url = `file:${join(dir, "test.db")}`;

const NOW = Date.parse("2026-12-11T15:00:00.000Z");
const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;

function source(overrides: {
  id?: string;
  enabled?: boolean;
  intervalMinutes?: number;
  lastSuccessAt?: Date | null;
  lastStatus?: string | null;
}) {
  return {
    id: overrides.id ?? "s1",
    enabled: overrides.enabled ?? true,
    intervalMinutes: overrides.intervalMinutes ?? 30,
    lastSuccessAt:
      overrides.lastSuccessAt === undefined
        ? new Date(NOW - 10 * MINUTE_MS)
        : overrides.lastSuccessAt,
    lastStatus: overrides.lastStatus ?? "success",
  };
}

describe("reconciliación de fuentes (F8-06)", () => {
  it("umbral: max(4× intervalo, 2 h)", () => {
    expect(staleThresholdMs(30)).toBe(STALE_MIN_MS);
    expect(staleThresholdMs(15)).toBe(STALE_MIN_MS);
    expect(staleThresholdMs(60)).toBe(4 * 60 * MINUTE_MS);
    expect(staleThresholdMs(24 * 60)).toBe(4 * 24 * 60 * MINUTE_MS);
  });

  it("fuente fresca ⇒ ok; en el umbral exacto ⇒ ok; pasada ⇒ stale", () => {
    const fresh = evaluateSourceStaleness(source({}), NOW);
    expect(fresh).toMatchObject({ stale: false, reason: "ok" });

    const atThreshold = evaluateSourceStaleness(
      source({ lastSuccessAt: new Date(NOW - STALE_MIN_MS) }),
      NOW,
    );
    expect(atThreshold).toMatchObject({ stale: false, reason: "ok", ageMs: STALE_MIN_MS });

    const pastThreshold = evaluateSourceStaleness(
      source({ lastSuccessAt: new Date(NOW - STALE_MIN_MS - 1) }),
      NOW,
    );
    expect(pastThreshold).toMatchObject({ stale: true, reason: "stale" });
  });

  it("sin lastSuccessAt ⇒ stale reason=never, sin edad", () => {
    const never = evaluateSourceStaleness(source({ lastSuccessAt: null, lastStatus: null }), NOW);
    expect(never).toMatchObject({ stale: true, reason: "never", ageMs: null });
  });

  it("fuente desactivada nunca se reporta vencida", () => {
    const disabled = evaluateSourceStaleness(
      source({ enabled: false, lastSuccessAt: new Date(NOW - 30 * 24 * HOUR_MS) }),
      NOW,
    );
    expect(disabled).toMatchObject({ stale: false, reason: "disabled" });
  });

  describe("reconcileSources contra DB (sin ninguna corrida registrada)", () => {
    let db: Db;
    let client: ReturnType<typeof createDb>["client"];

    beforeAll(async () => {
      const created = createDb(url);
      db = created.db;
      client = created.client;
      await migrate(db, { migrationsFolder: "./drizzle" });

      await db.insert(platforms).values({ id: "p1", name: "P1", kind: "product" });
      await db.insert(sources).values([
        {
          id: "fresh",
          platformId: "p1",
          kind: "github_release",
          url: "https://example.com/fresh",
          intervalMinutes: 30,
          enabled: true,
          lastSuccessAt: new Date(NOW - 10 * MINUTE_MS),
          lastStatus: "success",
        },
        {
          id: "stale",
          platformId: "p1",
          kind: "github_release",
          url: "https://example.com/stale",
          intervalMinutes: 30,
          enabled: true,
          lastSuccessAt: new Date(NOW - 5 * HOUR_MS),
          lastStatus: "error",
        },
        {
          id: "never",
          platformId: "p1",
          kind: "rss",
          url: "https://example.com/never",
          intervalMinutes: 30,
          enabled: true,
          lastSuccessAt: null,
          lastStatus: null,
        },
        {
          id: "disabled-old",
          platformId: "p1",
          kind: "rss",
          url: "https://example.com/disabled",
          intervalMinutes: 30,
          enabled: false,
          lastSuccessAt: new Date(NOW - 30 * 24 * HOUR_MS),
          lastStatus: "success",
        },
      ]);
    });

    afterAll(() => {
      client.close();
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {
        // En Windows el handle de libSQL puede seguir tomado; el SO limpia el temp.
      }
    });

    it("detecta vencidas sin depender de corridas/cron: never primero, luego la más vieja", async () => {
      const result = await reconcileSources(db, NOW);

      expect(result.totalEnabled).toBe(3);
      expect(result.checkedAt.getTime()).toBe(NOW);
      expect(result.stale.map((entry) => entry.sourceId)).toEqual(["never", "stale"]);
      expect(result.stale[0]).toMatchObject({ reason: "never", ageMs: null });
      expect(result.stale[1]).toMatchObject({
        reason: "stale",
        ageMs: 5 * HOUR_MS,
        lastStatus: "error",
      });
    });
  });
});
