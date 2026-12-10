// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { POST } from "@/app/api/cron/collect/route";

const SECRET = "test-cron-secret-0123456789";
let previous: string | undefined;

function request(headers: Record<string, string> = {}): Request {
  return new Request("http://localhost/api/cron/collect", { method: "POST", headers });
}

beforeEach(() => {
  previous = process.env.CRON_SECRET;
  process.env.CRON_SECRET = SECRET;
});

afterEach(() => {
  if (previous === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = previous;
});

describe("POST /api/cron/collect", () => {
  it("sin header Authorization ⇒ 401", async () => {
    const res = await POST(request());
    expect(res.status).toBe(401);
  });

  it("secreto incorrecto ⇒ 401", async () => {
    const res = await POST(request({ authorization: "Bearer wrong-secret" }));
    expect(res.status).toBe(401);
  });

  it("token sin prefijo Bearer ⇒ 401", async () => {
    const res = await POST(request({ authorization: SECRET }));
    expect(res.status).toBe(401);
  });

  it("secreto correcto ⇒ 200 con status ok", async () => {
    const res = await POST(request({ authorization: `Bearer ${SECRET}` }));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { status?: unknown; triggeredAt?: unknown };
    expect(body.status).toBe("ok");
    expect(typeof body.triggeredAt).toBe("string");
  });

  it("sin CRON_SECRET configurado ⇒ 503 (nunca acepta por fallback)", async () => {
    delete process.env.CRON_SECRET;
    const res = await POST(request({ authorization: "Bearer dev-secret" }));
    expect(res.status).toBe(503);
  });
});
