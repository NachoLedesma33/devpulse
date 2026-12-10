/** Seed ligero para Lighthouse (F10-06): inserta datos de ejemplo para que las paginas rindan con contenido. */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { seedCatalog } from "@/lib/db/seed";
import * as schema from "@/lib/db/schema";

async function main(): Promise<void> {
  const url = process.env.TURSO_DATABASE_URL ?? "file:./.tmp/lh.db";
  const authToken = process.env.TURSO_AUTH_TOKEN;
  const client = createClient(authToken ? { url, authToken } : { url });
  const db = drizzle({ client, schema });
  await migrate(db, { migrationsFolder: "./drizzle" });
  await seedCatalog(db);

  // Datos de ejemplo para Lighthouse
  const now = Date.now();
  const entitiesToInsert: Array<typeof schema.entities.$inferInsert> = [
    {
      id: "ent-opencode-release",
      platformId: "opencode",
      sourceId: "opencode-releases",
      entityType: "product",
      externalKey: "sst/opencode",
      canonicalUrl: "https://github.com/sst/opencode",
      firstSeenAt: new Date(now - 30 * 24 * 3600_000),
      lastSeenAt: new Date(now),
      state: "active",
      matchedRule: null,
    },
    {
      id: "ent-gpt5",
      platformId: "openai",
      sourceId: "openrouter-models",
      entityType: "model",
      externalKey: "openai/gpt-5",
      canonicalUrl: "https://openrouter.ai/openai/gpt-5",
      firstSeenAt: new Date(now - 10 * 24 * 3600_000),
      lastSeenAt: new Date(now),
      state: "active",
      matchedRule: null,
    },
  ];

  for (const e of entitiesToInsert) {
    await db.insert(schema.entities).values(e).onConflictDoNothing();
  }

  // Snapshot + cambio de ejemplo
  await db
    .insert(schema.snapshots)
    .values({
      id: "snap-1",
      entityId: "ent-gpt5",
      capturedAt: new Date(now),
      contentHash: "deadbeef",
      payload: {},
      sourceUrl: "https://openrouter.ai/api/v1/models",
      httpStatus: 200,
    })
    .onConflictDoNothing();

  await db
    .insert(schema.changes)
    .values({
      id: "change-1",
      entityId: "ent-gpt5",
      snapshotId: "snap-1",
      previousSnapshotId: null,
      changeType: "PRICE_CHANGED",
      severity: "medium",
      matchedRule: null,
      confidence: 90,
      hecho: "Precio cambió",
      interpretacion: "Nuevo precio informado por OpenRouter",
      hipotesis: null,
      detectedAt: new Date(now),
      summary: "Precio de entrada bajó a US$ 1.25 / 1M tokens",
      changedFields: { inputPrice: { from: "1.5", to: "1.25" } },
      evidenceUrl: "https://openrouter.ai",
      dedupeKey: "seed-gpt5-price",
      pinned: false,
    })
    .onConflictDoNothing();

  // Modelo de ejemplo
  await db
    .insert(schema.models)
    .values({
      id: "model-gpt5",
      entityId: "ent-gpt5",
      name: "GPT-5",
      provider: "OpenAI",
      inputPrice: "1.25",
      outputPrice: "10.00",
      currency: "USD",
      contextWindow: 200_000,
      capabilities: {},
      freeState: "paid",
      availability: "available",
      firstSeenAt: new Date(now - 10 * 24 * 3600_000),
      lastUpdatedAt: new Date(now),
    })
    .onConflictDoNothing();

  // Release de ejemplo
  await db
    .insert(schema.releases)
    .values({
      id: "rel-opencode-2.4.6",
      entityId: "ent-opencode-release",
      version: "v2.4.6",
      channel: "desktop",
      publishedAt: new Date(now - 2 * 24 * 3600_000),
      notesUrl: "https://github.com/sst/opencode/releases/tag/v2.4.6",
      highlights: ["Bug fix"],
    })
    .onConflictDoNothing();

  // Promocion de ejemplo
  await db
    .insert(schema.promotions)
    .values({
      id: "promo-gpt5",
      entityId: "ent-gpt5",
      status: "active",
      startsAt: new Date(now - 3600_000),
      endsAt: new Date(now + 7 * 24 * 3600_000),
      conditions: "Descuento temporal",
      sourceUrl: "https://openai.com",
    })
    .onConflictDoNothing();

  console.log("Seed de Lighthouse listo");
}

void main();
