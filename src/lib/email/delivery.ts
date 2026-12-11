import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";

import type { Db } from "@/lib/db/client";
import { notifications, type Notification } from "@/lib/db/schema";

import type { EmailTransport, SendEmailParams } from "./transport";

/**
 * Registro y entrega de resúmenes (F7-05).
 *
 * - La fila en `notifications` se crea ANTES de enviar (`pending`), así un
 *   período nunca se envía dos veces: el índice único `(channel, period_start)`
 *   hace que el segundo disparo devuelva la fila existente sin reenviar.
 * - Éxito ⇒ `status=sent` con `sent_at` y `provider_message_id`.
 * - Fallo ⇒ reintento con backoff exponencial, máximo 3 intentos; al agotar,
 *   `status=failed` con `error_code`.
 */

export const NOTIFICATION_STATUSES = ["pending", "sent", "failed"] as const;
export type NotificationStatus = (typeof NOTIFICATION_STATUSES)[number];

export const MAX_DELIVERY_ATTEMPTS = 3;
const DEFAULT_BASE_DELAY_MS = 1000;

export interface DeliverSummaryParams {
  db: Db;
  transport: EmailTransport;
  channel: string;
  periodStart: Date;
  periodEnd: Date;
  itemCount: number;
  email: SendEmailParams;
  maxAttempts?: number;
  baseDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: number;
}

export interface DeliverSummaryResult {
  notificationId: string;
  status: NotificationStatus;
  attempts: number;
  skippedDuplicate: boolean;
  providerMessageId: string | null;
  errorCode: string | null;
}

type SleepFn = (ms: number) => Promise<void>;

const defaultSleep: SleepFn = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function toErrorCode(error: unknown): string {
  if (error instanceof Error && error.name) {
    return (
      error.name
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, "_")
        .slice(0, 64) || "SEND_FAILED"
    );
  }
  return "SEND_FAILED";
}

function asStatus(value: string): NotificationStatus {
  return (NOTIFICATION_STATUSES as readonly string[]).includes(value)
    ? (value as NotificationStatus)
    : "pending";
}

export async function getNotificationByChannelPeriod(
  db: Db,
  channel: string,
  periodStart: Date,
): Promise<Notification | undefined> {
  const [row] = await db
    .select()
    .from(notifications)
    .where(and(eq(notifications.channel, channel), eq(notifications.periodStart, periodStart)));
  return row;
}

export async function deliverSummary(params: DeliverSummaryParams): Promise<DeliverSummaryResult> {
  const { db, transport, channel, periodStart, periodEnd, itemCount, email } = params;
  const now = params.now ?? Date.now();
  const sleep = params.sleep ?? defaultSleep;
  const baseDelayMs = params.baseDelayMs ?? DEFAULT_BASE_DELAY_MS;
  const maxAttempts = Math.min(
    MAX_DELIVERY_ATTEMPTS,
    Math.max(1, Math.floor(params.maxAttempts ?? MAX_DELIVERY_ATTEMPTS)),
  );

  const [created] = await db
    .insert(notifications)
    .values({
      id: randomUUID(),
      channel,
      periodStart,
      periodEnd,
      status: "pending",
      itemCount,
    })
    .onConflictDoNothing({
      target: [notifications.channel, notifications.periodStart],
    })
    .returning();

  if (!created) {
    const existing = await getNotificationByChannelPeriod(db, channel, periodStart);
    if (!existing) {
      throw new Error(
        `Conflicto de notificación sin fila para ${channel}@${periodStart.toISOString()}`,
      );
    }
    return {
      notificationId: existing.id,
      status: asStatus(existing.status),
      attempts: 0,
      skippedDuplicate: true,
      providerMessageId: existing.providerMessageId ?? null,
      errorCode: existing.errorCode ?? null,
    };
  }

  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const result = await transport.send(email);
      await db
        .update(notifications)
        .set({
          status: "sent",
          sentAt: new Date(now),
          providerMessageId: result.messageId,
          errorCode: null,
        })
        .where(eq(notifications.id, created.id));
      return {
        notificationId: created.id,
        status: "sent",
        attempts: attempt,
        skippedDuplicate: false,
        providerMessageId: result.messageId,
        errorCode: null,
      };
    } catch (error) {
      lastError = error;
      if (attempt < maxAttempts) {
        await sleep(baseDelayMs * 2 ** (attempt - 1));
      }
    }
  }

  const errorCode = toErrorCode(lastError);
  await db
    .update(notifications)
    .set({ status: "failed", errorCode })
    .where(eq(notifications.id, created.id));
  return {
    notificationId: created.id,
    status: "failed",
    attempts: maxAttempts,
    skippedDuplicate: false,
    providerMessageId: null,
    errorCode,
  };
}
