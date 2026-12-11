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
  DEFAULT_RETENTION_DAYS,
  getRetentionDays,
  getSetting,
  setSetting,
} from "@/lib/db/settings";
import { ADMIN_SESSION_COOKIE, signSession } from "@/lib/security/admin-auth";

const dir = mkdtempSync(join(tmpdir(), "devpulse-settings-"));
const url = `file:${join(dir, "test.db")}`;
const SECRET = "test-admin-secret-0123456789abcdef";

describe("settings (F11-08) y API admin/settings (F11-09)", () => {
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

  it("getRetentionDays sin fila ⇒ default explícito", async () => {
    expect(await getSetting(db, "retentionDays")).toBeUndefined();
    expect(await getRetentionDays(db)).toBe(DEFAULT_RETENTION_DAYS);
  });

  it("setSetting valida, inserta y actualiza (upsert) con updatedAt", async () => {
    const first = await setSetting(db, "retentionDays", 15);
    expect(first.value).toBe(15);
    expect(await getRetentionDays(db)).toBe(15);

    const second = await setSetting(db, "retentionDays", 30);
    expect(second.value).toBe(30);
    expect(Number(second.updatedAt)).toBeGreaterThanOrEqual(Number(first.updatedAt));
    expect(await getRetentionDays(db)).toBe(30);
  });

  it("setSetting rechaza valores fuera del schema", async () => {
    await expect(setSetting(db, "retentionDays", 99)).rejects.toThrow();
    await expect(setSetting(db, "retentionDays", "quince")).rejects.toThrow();
  });

  it("valor inválido guardado en DB ⇒ error visible, no default silencioso", async () => {
    await db
      .insert(settings)
      .values({ key: "retentionDays", value: 99, updatedAt: new Date() })
      .onConflictDoUpdate({ target: settings.key, set: { value: 99, updatedAt: new Date() } });
    await expect(getRetentionDays(db)).rejects.toThrow(/retentionDays/);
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

  it("GET sin sesión ⇒ 401", async () => {
    const res = await GET(request("GET"));
    expect(res.status).toBe(401);
  });

  it("PUT sin sesión ⇒ 401; con sesión pero otro Origin ⇒ 403", async () => {
    const sinSesion = await PUT(
      request("PUT", {
        origin: "http://localhost",
        body: { key: "retentionDays", value: 15 },
      }),
    );
    expect(sinSesion.status).toBe(401);

    const otroOrigen = await PUT(
      request("PUT", {
        cookie: validCookie,
        origin: "https://evil.example",
        body: { key: "retentionDays", value: 15 },
      }),
    );
    expect(otroOrigen.status).toBe(403);
  });

  it("PUT con sesión y mismo Origin: clave/valor inválidos ⇒ 400", async () => {
    const claveMala = await PUT(
      request("PUT", {
        cookie: validCookie,
        origin: "http://localhost",
        body: { key: "otraClave", value: 15 },
      }),
    );
    expect(claveMala.status).toBe(400);

    const valorMalo = await PUT(
      request("PUT", {
        cookie: validCookie,
        origin: "http://localhost",
        body: { key: "retentionDays", value: 99 },
      }),
    );
    expect(valorMalo.status).toBe(400);
  });

  it("PUT válido ⇒ 200 y GET refleja el nuevo valor", async () => {
    const res = await PUT(
      request("PUT", {
        cookie: validCookie,
        origin: "http://localhost",
        body: { key: "retentionDays", value: 15 },
      }),
    );
    expect(res.status).toBe(200);
    const putBody = (await res.json()) as { key?: unknown; value?: unknown };
    expect(putBody).toMatchObject({ key: "retentionDays", value: 15 });

    const getRes = await GET(request("GET", { cookie: validCookie }));
    expect(getRes.status).toBe(200);
    const getBody = (await getRes.json()) as { retentionDays?: unknown };
    expect(getBody.retentionDays).toBe(15);
  });
});
