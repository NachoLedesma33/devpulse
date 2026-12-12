// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

const searchChanges = vi.hoisted(() => vi.fn());

vi.mock("@/lib/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/lib/db/repositories", () => ({ searchChanges }));

import { GET } from "@/app/(dashboard)/feed/rss.xml/route";

function row(summary: string) {
  return {
    change: {
      id: "c1",
      changeType: "PRICE_CHANGED",
      severity: "medium",
      summary,
      detectedAt: new Date("2026-12-12T02:27:40.000Z"),
    },
    entity: { externalKey: "openai/gpt-5", platformId: "openai" },
  };
}

describe("GET /feed/rss.xml", () => {
  it("responde XML RSS (nunca JSON) con ítems enlazados al feed", async () => {
    searchChanges.mockResolvedValue([row("Precio de entrada bajó")]);

    const res = await GET();

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/rss+xml");
    const body = await res.text();
    expect(body.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(body).toContain('<rss version="2.0">');
    expect(body).toContain("<title>Cambio de precio · openai/gpt-5</title>");
    expect(body).toContain("/feed/c1");
    expect(body.trimStart().startsWith("{")).toBe(false);
  });

  it("escapa XML en la descripción", async () => {
    searchChanges.mockResolvedValue([row(`<script>alert("x")</script> & fin`)]);

    const body = await (await GET()).text();

    expect(body).not.toContain("<script>");
    expect(body).toContain("&lt;script&gt;");
    expect(body).toContain("&amp;");
    expect(body).toContain("&quot;x&quot;");
  });

  it("acota descripciones largas a 280 caracteres", async () => {
    searchChanges.mockResolvedValue([row("x".repeat(5000))]);

    const body = await (await GET()).text();

    expect(body).not.toContain("x".repeat(281));
    expect(body).toContain("x".repeat(280));
  });

  it("sin cambios responde canal vacío válido", async () => {
    searchChanges.mockResolvedValue([]);

    const res = await GET();
    const body = await res.text();

    expect(res.status).toBe(200);
    expect(body).toContain("<channel>");
    expect(body).not.toContain("<item>");
  });
});
