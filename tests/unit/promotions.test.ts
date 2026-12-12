// @vitest-environment node
import { count } from "drizzle-orm";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createDb, type Db } from "@/lib/db/client";
import { entities, models, promotions } from "@/lib/db/schema";
import { seedCatalog } from "@/lib/db/seed";
import {
  classifyPromotion,
  formatPromotionDate,
  promotionRelativeNote,
  promotionStatusLabel,
  promotionStatusNote,
} from "@/lib/models/promotions";
import { listPromotions } from "@/lib/db/repositories";

const at = (iso: string) => new Date(iso);

describe("classifyPromotion (F5-04)", () => {
  const now = at("2026-12-09T12:00:00.000Z");

  it("sin fechas declaradas nunca es active", () => {
    expect(classifyPromotion({}, now)).toBe("unknown");
    expect(classifyPromotion({ startsAt: null, endsAt: null }, now)).toBe("unknown");
    expect(promotionStatusLabel("unknown")).toBe("Sin fechas declaradas");
  });

  it("declara activa solo dentro de la ventana, con limites inclusivos", () => {
    const window = {
      startsAt: at("2026-12-01T00:00:00.000Z"),
      endsAt: at("2026-12-15T00:00:00.000Z"),
    };
    expect(classifyPromotion(window, now)).toBe("active");
    expect(classifyPromotion(window, at("2026-12-01T00:00:00.000Z"))).toBe("active");
    expect(classifyPromotion(window, at("2026-12-15T00:00:00.000Z"))).toBe("active");
    expect(classifyPromotion(window, at("2026-12-15T00:00:00.001Z"))).toBe("expired");
    expect(classifyPromotion(window, at("2026-11-30T23:59:59.999Z"))).toBe("upcoming");
  });

  it("con una sola fecha no inventa la otra", () => {
    expect(classifyPromotion({ endsAt: at("2026-12-20T00:00:00.000Z") }, now)).toBe("active");
    expect(classifyPromotion({ endsAt: at("2026-12-01T00:00:00.000Z") }, now)).toBe("expired");
    expect(classifyPromotion({ startsAt: at("2026-12-20T00:00:00.000Z") }, now)).toBe("upcoming");
    expect(classifyPromotion({ startsAt: at("2026-12-01T00:00:00.000Z") }, now)).toBe("active");
  });

  it("explica en la UI por que no se afirma vigencia", () => {
    expect(promotionStatusNote({})).toContain("no declara fechas");
    expect(promotionStatusNote({ endsAt: now })).toContain("inicio");
    expect(formatPromotionDate(null)).toBe("sin fecha declarada");
    expect(formatPromotionDate(at("2026-12-15T12:00:00.000Z"))).toMatch(/^15\/12\/2026$/);
  });

  it("cuenta regresiva legible segun estado", () => {
    expect(promotionRelativeNote({ endsAt: at("2026-12-12T12:00:00.000Z") }, now)).toBe(
      "Vence en 3 días",
    );
    expect(promotionRelativeNote({ endsAt: at("2026-12-09T17:00:00.000Z") }, now)).toBe(
      "Vence en 5 h",
    );
    expect(promotionRelativeNote({ startsAt: at("2026-12-10T12:00:00.000Z") }, now)).toBe(
      "Empieza en 24 h",
    );
    expect(promotionRelativeNote({ endsAt: at("2026-12-08T12:00:00.000Z") }, now)).toBe(
      "Venció hace 24 h",
    );
    expect(promotionRelativeNote({}, now)).toBe("");
    expect(promotionRelativeNote({ startsAt: at("2026-12-01T00:00:00.000Z") }, now)).toBe("");
  });
});

describe("listPromotions (F5-04)", () => {
  const dir = mkdtempSync(join(tmpdir(), "devpulse-promotions-"));
  const url = `file:${join(dir, "test.db")}`;
  let db: Db;
  let client: ReturnType<typeof createDb>["client"];

  beforeAll(async () => {
    const created = createDb(url);
    db = created.db;
    client = created.client;
    await migrate(db, { migrationsFolder: "./drizzle" });
    await seedCatalog(db);

    const now = at("2026-12-09T00:00:00.000Z");
    await db.insert(entities).values({
      id: "ent-promo",
      platformId: "openrouter",
      sourceId: "openrouter-models",
      entityType: "model",
      externalKey: "vendor/modelo-promo",
      canonicalUrl: "https://openrouter.ai/vendor/modelo-promo",
      firstSeenAt: now,
      lastSeenAt: now,
    });
    await db.insert(models).values({
      id: "model-promo",
      entityId: "ent-promo",
      name: "Modelo promo",
      provider: "vendor",
      inputPrice: "0.000000",
      outputPrice: "0.000000",
      currency: "USD",
      contextWindow: 8192,
      freeState: "free",
      availability: "available",
      firstSeenAt: now,
      lastUpdatedAt: now,
    });
    await db.insert(promotions).values([
      {
        id: "promo-dated",
        entityId: "ent-promo",
        status: "active",
        startsAt: at("2026-12-01T00:00:00.000Z"),
        endsAt: at("2026-12-15T00:00:00.000Z"),
        conditions: "Uso gratuito con límite diario.",
        sourceUrl: "https://openrouter.ai/vendor/modelo-promo",
      },
      {
        id: "promo-undated",
        entityId: "ent-promo",
        status: "unknown",
        conditions: "Aviso sin fechas.",
      },
    ]);
  });

  afterAll(() => {
    client.close();
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // Windows puede retener el handle de libSQL; el SO limpia el temp.
    }
  });

  it("devuelve la promocion con su entidad y el modelo asociado", async () => {
    const rows = await listPromotions(db);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.promotion.startsAt).not.toBeNull();
    expect(rows[0]?.model?.id).toBe("model-promo");
    expect(rows[1]?.promotion.startsAt).toBeNull();

    const [total] = await db.select({ n: count() }).from(promotions);
    expect(total?.n).toBe(2);
  });
});
