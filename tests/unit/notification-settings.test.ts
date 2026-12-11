// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { GET, PUT } from "@/app/api/admin/settings/route";
import { createDb, type Db } from "@/lib/db/client";
import { settings } from "@/lib/db/schema";
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  getNotificationSettings,
  setNotificationSettings,
  setSetting,
} from "@/lib/db/settings";
import { ADMIN_SESSION_COOKIE, signSession } from "@/lib/security/admin-auth";

const dir = mkdtempSync(join(tmpdir(), "devpulse-notif-settings-"));
const url = `file:${join(dir, "test.db")}`;
const SECRET = "test-admin-secret-0123456789abcdef";

describe("settings de notificación (F7-06)", () => {
  let db: Db;
  let client: ReturnType<typeof createDb>["client"];

  beforeAll(async () => {
    const created = createDb(url);
    db = created.db;
    client = created.client;
    await migrate(db, { migrationsFolder: "./drizzle" });
    process.env.TURSO_DATABASE_URL = url;
    process.env.ADMIN_SECRET = SECRET;
  });

  afterAll(() => {
    client.close();
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.ADMIN_SECRET;
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // En Windows el handle de libSQL puede seguir tomado; el SO limpia el temp.
    }
  });

  it("sin filas ⇒ defaults explícitos", async () => {
    expect(await getNotificationSettings(db)).toEqual(DEFAULT_NOTIFICATION_SETTINGS);
  });

  it("setNotificationSettings parcial persiste y no toca el resto", async () => {
    const updated = await setNotificationSettings(db, {
      recipient: "nacho@example.com",
      frequency: "daily",
      platforms: ["opencode", "ollama"],
    });

    expect(updated.recipient).toBe("nacho@example.com");
    expect(updated.frequency).toBe("daily");
    expect(updated.platforms).toEqual(["opencode", "ollama"]);
    expect(updated.minSeverity).toBe(DEFAULT_NOTIFICATION_SETTINGS.minSeverity);
    expect(updated.maxItems).toBe(DEFAULT_NOTIFICATION_SETTINGS.maxItems);
    expect(await getNotificationSettings(db)).toEqual(updated);
  });

  it("rechaza valores fuera de schema por clave", async () => {
    await expect(setSetting(db, "notificationRecipient", "no-es-email")).rejects.toThrow();
    await expect(setSetting(db, "notificationFrequency", "monthly")).rejects.toThrow();
    await expect(setSetting(db, "notificationMinSeverity", "urgente")).rejects.toThrow();
    await expect(setSetting(db, "notificationMaxItems", 0)).rejects.toThrow();
    await expect(setSetting(db, "notificationMaxItems", 101)).rejects.toThrow();
    await expect(setSetting(db, "notificationPlatforms", ["OpenCode AI"])).rejects.toThrow();
  });

  it("valor inválido guardado en DB ⇒ error visible", async () => {
    await db
      .insert(settings)
      .values({ key: "notificationFrequency", value: "monthly", updatedAt: new Date() })
      .onConflictDoUpdate({
        target: settings.key,
        set: { value: "monthly", updatedAt: new Date() },
      });
    await expect(getNotificationSettings(db)).rejects.toThrow(/notificationFrequency/);
    await setSetting(db, "notificationFrequency", "daily");
  });

  function request(
    method: "GET" | "PUT",
    options: { cookie?: string; origin?: string; body?: unknown } = {},
  ): Request {
    const headers = new Headers();
    if (options.cookie) headers.set("cookie", options.cookie);
    if (options.origin) headers.set("origin", options.origin);
    const init: RequestInit = { method, headers };
    if (options.body !== undefined) init.body = JSON.stringify(options.body);
    return new Request("http://localhost/api/admin/settings", init);
  }

  const validCookie = `${ADMIN_SESSION_COOKIE}=${signSession(SECRET)}`;

  it("API: PUT destinatario inválido ⇒ 400; válido ⇒ 200 y GET lo refleja", async () => {
    const bad = await PUT(
      request("PUT", {
        cookie: validCookie,
        origin: "http://localhost",
        body: { key: "notificationRecipient", value: "no-es-email" },
      }),
    );
    expect(bad.status).toBe(400);

    const good = await PUT(
      request("PUT", {
        cookie: validCookie,
        origin: "http://localhost",
        body: { key: "notificationRecipient", value: "otro@example.com" },
      }),
    );
    expect(good.status).toBe(200);

    const getRes = await GET(request("GET", { cookie: validCookie }));
    expect(getRes.status).toBe(200);
    const body = (await getRes.json()) as {
      notificationSettings?: { recipient?: unknown; frequency?: unknown };
    };
    expect(body.notificationSettings?.recipient).toBe("otro@example.com");
    expect(body.notificationSettings?.frequency).toBe("daily");
  });
});
