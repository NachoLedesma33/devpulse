// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { POST } from "@/app/api/admin/email/preview/route";
import { createDb, type Db } from "@/lib/db/client";
import { changes, entities, notifications, platforms, snapshots, sources } from "@/lib/db/schema";
import { setSetting } from "@/lib/db/settings";
import { currentPeriodWindow, loadSummaryItems } from "@/lib/email/report";
import { ADMIN_SESSION_COOKIE, signSession } from "@/lib/security/admin-auth";

const dir = mkdtempSync(join(tmpdir(), "devpulse-email-preview-"));
const url = `file:${join(dir, "test.db")}`;
const SECRET = "test-admin-secret-0123456789abcdef";

interface PreviewBody {
  status?: string;
  simulated?: boolean;
  reports?: { platform?: string; status?: string; skippedDuplicate?: boolean }[];
  error?: string;
}

describe("preview de resumen por email (F7-07)", () => {
  let db: Db;
  let client: ReturnType<typeof createDb>["client"];

  beforeAll(async () => {
    const created = createDb(url);
    db = created.db;
    client = created.client;
    await migrate(db, { migrationsFolder: "./drizzle" });
    process.env.TURSO_DATABASE_URL = url;
    process.env.ADMIN_SECRET = SECRET;
    process.env.LOCAL_EMAIL = "1";
  });

  afterAll(() => {
    client.close();
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.ADMIN_SECRET;
    delete process.env.LOCAL_EMAIL;
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // En Windows el handle de libSQL puede seguir tomado; el SO limpia el temp.
    }
  });

  it("ventana de período en TZ Córdoba: semanal arranca el lunes, diario hoy", () => {
    // Miércoles 2026-12-16 12:00 en Córdoba.
    const wednesday = Date.parse("2026-12-16T15:00:00.000Z");
    expect(currentPeriodWindow("weekly", wednesday).periodStart.toISOString()).toBe(
      "2026-12-14T03:00:00.000Z",
    );
    expect(currentPeriodWindow("daily", wednesday).periodStart.toISOString()).toBe(
      "2026-12-16T03:00:00.000Z",
    );
    // Domingo: sigue siendo la semana del lunes anterior.
    const sunday = Date.parse("2026-12-13T15:00:00.000Z");
    expect(currentPeriodWindow("weekly", sunday).periodStart.toISOString()).toBe(
      "2026-12-07T03:00:00.000Z",
    );
    // Lunes 01:00 en Córdoba: la semana arranca ese mismo día.
    const monday = Date.parse("2026-12-14T04:00:00.000Z");
    expect(currentPeriodWindow("weekly", monday).periodStart.toISOString()).toBe(
      "2026-12-14T03:00:00.000Z",
    );
  });

  const validCookie = `${ADMIN_SESSION_COOKIE}=${signSession(SECRET)}`;

  function post(cookie?: string): Request {
    const headers = new Headers({ origin: "http://localhost" });
    if (cookie) headers.set("cookie", cookie);
    return new Request("http://localhost/api/admin/email/preview", { method: "POST", headers });
  }

  it("sin sesión ⇒ 401", async () => {
    const res = await POST(post());
    expect(res.status).toBe(401);
  });

  it("sin destinatario configurado ⇒ 400", async () => {
    const res = await POST(post(validCookie));
    expect(res.status).toBe(400);
    const body = (await res.json()) as PreviewBody;
    expect(body.error).toMatch(/notificationRecipient/);
  });

  it("con destinatario pero sin ítems del período ⇒ empty, sin filas", async () => {
    await setSetting(db, "notificationRecipient", "nacho@example.com");

    const res = await POST(post(validCookie));
    expect(res.status).toBe(200);
    const body = (await res.json()) as PreviewBody;
    expect(body.status).toBe("empty");
    expect(body.simulated).toBe(true);

    const rows = await db.select().from(notifications);
    expect(rows).toHaveLength(0);
  });

  it("con ítems reales ⇒ sent (simulado) y segundo disparo no duplica", async () => {
    const now = Date.now();
    const { periodStart } = currentPeriodWindow("weekly", now);
    const detectedAt = new Date(
      periodStart.getTime() + Math.floor((now - periodStart.getTime()) / 2),
    );

    await db.insert(platforms).values({ id: "opencode", name: "OpenCode", kind: "product" });
    await db.insert(sources).values({
      id: "opencode-releases",
      platformId: "opencode",
      kind: "github_release",
      url: "https://example.com/opencode/releases",
    });
    await db.insert(entities).values({
      id: "e-opencode",
      platformId: "opencode",
      sourceId: "opencode-releases",
      entityType: "release",
      externalKey: "opencode/v1",
      firstSeenAt: periodStart,
      lastSeenAt: detectedAt,
    });
    await db.insert(snapshots).values({
      id: "snap-opencode",
      entityId: "e-opencode",
      capturedAt: detectedAt,
      contentHash: "h1",
      payload: {},
    });
    await db.insert(changes).values({
      id: "c-opencode",
      entityId: "e-opencode",
      snapshotId: "snap-opencode",
      changeType: "VERSION_RELEASED",
      severity: "high",
      detectedAt,
      summary: "Nueva versión publicada",
      dedupeKey: "preview-opencode-1",
    });

    const first = await POST(post(validCookie));
    expect(first.status).toBe(200);
    const firstBody = (await first.json()) as PreviewBody;
    expect(firstBody.status).toBe("sent");
    expect(firstBody.simulated).toBe(true);
    expect(firstBody.reports?.[0]?.platform).toBe("opencode");
    expect(firstBody.reports?.[0]?.skippedDuplicate).toBe(false);

    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.channel, "email-preview:opencode"));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.status).toBe("sent");
    expect(rows[0]?.itemCount).toBe(1);

    const second = await POST(post(validCookie));
    const secondBody = (await second.json()) as PreviewBody;
    expect(secondBody.status).toBe("sent");
    expect(secondBody.reports?.[0]?.skippedDuplicate).toBe(true);

    const afterSecond = await db
      .select()
      .from(notifications)
      .where(eq(notifications.channel, "email-preview:opencode"));
    expect(afterSecond).toHaveLength(1);
  });

  it("loadSummaryItems respeta el filtro de plataformas del setting", async () => {
    const past = new Date(Date.now() - 24 * 3600 * 1000);
    await db.insert(platforms).values({ id: "ollama", name: "Ollama", kind: "product" });
    await db.insert(sources).values({
      id: "ollama-releases",
      platformId: "ollama",
      kind: "github_release",
      url: "https://example.com/ollama/releases",
    });
    await db.insert(entities).values({
      id: "e-ollama",
      platformId: "ollama",
      sourceId: "ollama-releases",
      entityType: "release",
      externalKey: "ollama/v1",
      firstSeenAt: past,
      lastSeenAt: past,
    });
    await db.insert(snapshots).values({
      id: "snap-ollama",
      entityId: "e-ollama",
      capturedAt: past,
      contentHash: "h2",
      payload: {},
    });
    await db.insert(changes).values({
      id: "c-ollama",
      entityId: "e-ollama",
      snapshotId: "snap-ollama",
      changeType: "UPDATED",
      severity: "info",
      detectedAt: past,
      summary: "Cambio menor",
      dedupeKey: "preview-ollama-1",
    });

    const from = new Date(Date.now() - 30 * 24 * 3600 * 1000);
    const to = new Date(Date.now() + 60 * 1000);
    const onlyOllama = await loadSummaryItems(db, { from, to, platforms: ["ollama"] });
    expect(onlyOllama.map((item) => item.platform)).toEqual(["ollama"]);

    const all = await loadSummaryItems(db, { from, to, platforms: [] });
    expect(all.map((item) => item.platform).sort()).toEqual(["ollama", "opencode"]);
  });
});
