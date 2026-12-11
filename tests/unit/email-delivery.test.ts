// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createDb, type Db } from "@/lib/db/client";
import {
  deliverSummary,
  getNotificationByChannelPeriod,
  MAX_DELIVERY_ATTEMPTS,
  type DeliverSummaryParams,
} from "@/lib/email/delivery";
import type { EmailTransport, SendEmailParams } from "@/lib/email/transport";

const dir = mkdtempSync(join(tmpdir(), "devpulse-email-delivery-"));
const url = `file:${join(dir, "test.db")}`;

const PERIOD_START = new Date("2026-12-07T03:00:00.000Z");
const PERIOD_END = new Date("2026-12-14T03:00:00.000Z");
const NOW = Date.parse("2026-12-14T12:00:00.000Z");

const EMAIL: SendEmailParams = {
  to: "destino@example.com",
  subject: "Resumen semanal",
  html: "<p>hola</p>",
  text: "hola",
};

function okTransport(messageId = "msg-ok"): EmailTransport & { calls: number } {
  const transport = {
    calls: 0,
    async send(_params: SendEmailParams) {
      transport.calls += 1;
      return { messageId, accepted: [_params.to] };
    },
    async test() {
      return true;
    },
  };
  return transport;
}

function failingTransport(failuresBeforeSuccess: number) {
  const transport = {
    calls: 0,
    async send(_params: SendEmailParams) {
      transport.calls += 1;
      if (transport.calls <= failuresBeforeSuccess) {
        const error = new Error("SMTP caído");
        error.name = "SmtpError";
        throw error;
      }
      return { messageId: "msg-retry-ok", accepted: [_params.to] };
    },
    async test() {
      return true;
    },
  };
  return transport;
}

describe("deliverSummary (F7-05)", () => {
  let db: Db;
  let client: ReturnType<typeof createDb>["client"];

  beforeAll(async () => {
    const created = createDb(url);
    db = created.db;
    client = created.client;
    await migrate(db, { migrationsFolder: "./drizzle" });
  });

  afterAll(() => {
    client.close();
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // En Windows el handle de libSQL puede seguir tomado; el SO limpia el temp.
    }
  });

  function params(overrides: Partial<DeliverSummaryParams>): DeliverSummaryParams {
    return {
      db,
      transport: okTransport(),
      channel: "email-weekly",
      periodStart: PERIOD_START,
      periodEnd: PERIOD_END,
      itemCount: 3,
      email: EMAIL,
      sleep: async () => {},
      now: NOW,
      ...overrides,
    };
  }

  it("éxito al primer intento: fila sent con message_id, sent_at y conteo", async () => {
    const transport = okTransport("msg-1");
    const result = await deliverSummary(params({ transport }));

    expect(result).toMatchObject({
      status: "sent",
      attempts: 1,
      skippedDuplicate: false,
      providerMessageId: "msg-1",
    });

    const row = await getNotificationByChannelPeriod(db, "email-weekly", PERIOD_START);
    expect(row?.status).toBe("sent");
    expect(row?.providerMessageId).toBe("msg-1");
    expect(row?.sentAt).not.toBeNull();
    expect(row?.itemCount).toBe(3);
    expect(row?.errorCode).toBeNull();
  });

  it("segundo disparo del mismo período: no reenvía (índice único)", async () => {
    const transport = okTransport("msg-dupe");
    const result = await deliverSummary(params({ transport }));

    expect(result.skippedDuplicate).toBe(true);
    expect(result.status).toBe("sent");
    expect(result.attempts).toBe(0);
    expect(transport.calls).toBe(0);
  });

  it("falla y reintenta con backoff hasta lograrlo (≤3 intentos)", async () => {
    const transport = failingTransport(2);
    const sleeps: number[] = [];
    const periodStart = new Date(PERIOD_START.getTime() + 7 * 24 * 3600 * 1000);

    const result = await deliverSummary(
      params({
        transport,
        periodStart,
        baseDelayMs: 100,
        sleep: async (ms) => {
          sleeps.push(ms);
        },
      }),
    );

    expect(result).toMatchObject({
      status: "sent",
      attempts: 3,
      providerMessageId: "msg-retry-ok",
    });
    expect(transport.calls).toBe(3);
    expect(sleeps).toEqual([100, 200]);
  });

  it("agota reintentos: fila failed con error_code, sin sent_at", async () => {
    const transport = failingTransport(Number.POSITIVE_INFINITY);
    const periodStart = new Date(PERIOD_START.getTime() + 14 * 24 * 3600 * 1000);

    const result = await deliverSummary(params({ transport, periodStart }));

    expect(result.status).toBe("failed");
    expect(result.attempts).toBe(MAX_DELIVERY_ATTEMPTS);
    expect(result.errorCode).toBeTruthy();

    const row = await getNotificationByChannelPeriod(db, "email-weekly", periodStart);
    expect(row?.status).toBe("failed");
    expect(row?.errorCode).toBe(result.errorCode);
    expect(row?.sentAt).toBeNull();
    expect(row?.providerMessageId).toBeNull();
  });

  it("maxAttempts por encima de 3 se recorta a 3", async () => {
    const transport = failingTransport(Number.POSITIVE_INFINITY);
    const periodStart = new Date(PERIOD_START.getTime() + 21 * 24 * 3600 * 1000);

    const result = await deliverSummary(params({ transport, periodStart, maxAttempts: 99 }));

    expect(transport.calls).toBe(3);
    expect(result.attempts).toBe(3);
  });
});
