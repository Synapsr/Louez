import "server-only";

import { and, asc, eq, gt, inArray, lte, sql } from "drizzle-orm";
import { z } from "zod";

import {
  db,
  nativePushTickets as tickets,
  nativePushTokens as tokens,
  sessions,
  storeMembers,
} from "@louez/db";

import { env } from "@/env";
import { providerSignal, throwIfEffectAborted } from "@/lib/api/effect-signal";
import { log } from "@/lib/evlog";
import type { NativePushData } from "@/lib/native/protocol";

const BATCH_SIZE = 100;
const TIMEOUT_MS = 5_000;
/** Expo keeps a receipt a day; most are ready within 15 minutes. */
const RECEIPT_DELAY_MINUTES = 15;
const RECEIPT_LIFETIME_HOURS = 24;
/** Expo answers at most 1000 receipts per request. */
const RECEIPT_BATCH_SIZE = 1000;

/** The only verdict that removes a phone: its app is gone or its token was revoked. */
const DEVICE_NOT_REGISTERED = "DeviceNotRegistered";

const errorDetails = z.object({ error: z.string().optional() }).optional();

const ticketSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("ok"), id: z.string().min(1).max(64).optional() }),
  z.object({ status: z.literal("error"), details: errorDetails }),
]);

const receiptSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("ok") }),
  z.object({ status: z.literal("error"), details: errorDetails }),
]);

type Device = Pick<typeof tokens.$inferSelect, "id" | "token" | "platform">;
type Ticket = z.infer<typeof ticketSchema>;
type Message = { title: string; body: string; data: NativePushData };

const expoHeaders = () => ({
  "Content-Type": "application/json",
  ...(env.EXPO_ACCESS_TOKEN ? { Authorization: `Bearer ${env.EXPO_ACCESS_TOKEN}` } : {}),
});

async function sendBatch(devices: Device[], message: Message): Promise<Ticket[] | null> {
  const signal = providerSignal();
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  try {
    const response = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: expoHeaders(),
      redirect: "error",
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      body: JSON.stringify(
        devices.map(({ token, platform }) => ({
          to: token,
          ...message,
          sound: "default",
          ...(platform === "android"
            ? { channelId: "reservations" }
            : { threadId: message.data.storeId }),
        })),
      ),
    });
    if (!response.ok) return null;
    // Expo returns one ticket per message in order. Never guess which
    // installation an incomplete or malformed response belongs to.
    const result = z
      .object({ data: z.array(ticketSchema).length(devices.length) })
      .safeParse(await response.json());
    return result.success ? result.data.data : null;
  } catch {
    // Network errors and provider messages can contain tokens or personal data.
    throwIfEffectAborted();
    return null;
  }
}

/**
 * What a push's tickets say of each phone. Only `DeviceNotRegistered`
 * removes one; any other refusal (a rate limit, a message too big, the
 * provider's credentials) says nothing about the phone: it is counted, and
 * the outbox's retry backs off. An accepted push keeps its ticket until its
 * receipt is read (`collectNativePushReceipts`).
 */
async function recordTickets(devices: Device[], batch: Ticket[]) {
  const accepted: string[] = [];
  const gone: string[] = [];
  const failed: string[] = [];
  const pending: { id: string; deviceId: string }[] = [];
  for (const [index, ticket] of batch.entries()) {
    const { id: deviceId } = devices[index];
    if (ticket.status === "ok") {
      accepted.push(deviceId);
      if (ticket.id) pending.push({ id: ticket.id, deviceId });
    } else if (ticket.details?.error === DEVICE_NOT_REGISTERED) gone.push(deviceId);
    else failed.push(deviceId);
  }

  if (accepted.length) {
    await db
      .update(tokens)
      .set({ failureCount: 0, lastSuccessAt: new Date() })
      .where(inArray(tokens.id, accepted));
  }
  if (gone.length) await db.delete(tokens).where(inArray(tokens.id, gone));
  if (failed.length) {
    await db
      .update(tokens)
      .set({ failureCount: sql`${tokens.failureCount} + 1` })
      .where(inArray(tokens.id, failed));
  }
  // A phone deleted meanwhile has no ticket to keep: skip its row.
  if (pending.length) await db.insert(tickets).ignore().values(pending);
}

/**
 * The phones of the store's current members, like web push: once the app is
 * allowed to notify, a phone gets the events of every store its user belongs
 * to (the link's `?store=` opens the right one), while the session that
 * registered it lasts.
 */
export async function sendNativePush(
  message: Message,
  beforeSend: () => Promise<void>,
): Promise<{ sent: boolean; devices: number; error?: string }> {
  // Localify can run next dev against production data with outbound channels off.
  if (
    env.NODE_ENV === "development" &&
    env.NEXT_PUBLIC_APP_DOMAIN?.split(":")[0].endsWith(".localify")
  ) {
    return { sent: false, devices: 0 };
  }
  const { storeId } = message.data;
  const devices = await db
    .select({ id: tokens.id, token: tokens.token, platform: tokens.platform })
    .from(tokens)
    .innerJoin(
      storeMembers,
      and(eq(storeMembers.userId, tokens.userId), eq(storeMembers.storeId, storeId)),
    )
    .innerJoin(
      sessions,
      and(
        eq(sessions.id, tokens.sessionId),
        eq(sessions.userId, tokens.userId),
        gt(sessions.expiresAt, sql`NOW()`),
      ),
    );

  let sent = false;
  let error: string | undefined;
  for (let i = 0; i < devices.length; i += BATCH_SIZE) {
    const batch = devices.slice(i, i + BATCH_SIZE);
    await beforeSend();
    throwIfEffectAborted();
    const answer = await sendBatch(batch, message);
    if (!answer) {
      // A transport or configuration failure says nothing about individual tokens.
      error = "Expo push request failed";
      continue;
    }
    sent ||= answer.some((ticket) => ticket.status === "ok");
    if (answer.some((ticket) => ticket.status === "error")) {
      error = "Expo rejected one or more notifications";
    }
    try {
      await recordTickets(batch, answer);
    } catch {
      // A retry after Expo accepted a push would notify the same phone twice.
      error = "Failed to record Expo push tickets";
    }
  }
  if (error) log.warn("notifications", error);
  return { sent, devices: devices.length, error };
}

async function fetchReceipts(
  ids: string[],
): Promise<Record<string, z.infer<typeof receiptSchema>> | null> {
  try {
    const response = await fetch("https://exp.host/--/api/v2/push/getReceipts", {
      method: "POST",
      headers: expoHeaders(),
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      body: JSON.stringify({ ids }),
    });
    if (!response.ok) return null;
    const result = z
      .object({ data: z.record(z.string(), receiptSchema) })
      .safeParse(await response.json());
    return result.success ? result.data.data : null;
  } catch {
    // Provider errors can contain tokens: the next run asks again.
    return null;
  }
}

/**
 * Reads the receipts of accepted pushes, 15 minutes after they went out
 * (cron): a phone whose receipt says it is no longer registered is removed,
 * unless it registered again since that push. A receipt Expo no longer has
 * after a day is given up.
 */
export async function collectNativePushReceipts(): Promise<{
  checked: number;
  removed: number;
  failed: number;
}> {
  const due = await db
    .select({
      id: tickets.id,
      deviceId: tickets.deviceId,
      createdAt: tickets.createdAt,
      // In the database's time, as the ticket's own.
      expired: sql<number>`${tickets.createdAt} < NOW(3) - INTERVAL ${RECEIPT_LIFETIME_HOURS} HOUR`,
    })
    .from(tickets)
    .where(lte(tickets.createdAt, sql`NOW(3) - INTERVAL ${RECEIPT_DELAY_MINUTES} MINUTE`))
    .orderBy(asc(tickets.createdAt))
    .limit(RECEIPT_BATCH_SIZE);
  if (!due.length) return { checked: 0, removed: 0, failed: 0 };

  const receipts = await fetchReceipts(due.map((ticket) => ticket.id));
  if (!receipts) {
    log.warn("notifications", "Expo push receipts request failed");
    return { checked: 0, removed: 0, failed: 0 };
  }

  const done: string[] = [];
  let removed = 0;
  let failed = 0;
  for (const ticket of due) {
    const receipt = receipts[ticket.id];
    if (!receipt) {
      if (Number(ticket.expired)) done.push(ticket.id);
      continue;
    }
    done.push(ticket.id);
    if (receipt.status === "ok") continue;
    if (receipt.details?.error !== DEVICE_NOT_REGISTERED) {
      failed += 1;
      continue;
    }
    const [result] = await db
      .delete(tokens)
      .where(and(eq(tokens.id, ticket.deviceId), lte(tokens.registeredAt, ticket.createdAt)));
    removed += result.affectedRows;
  }
  if (done.length) await db.delete(tickets).where(inArray(tickets.id, done));
  if (failed) log.warn("notifications", `Expo refused ${failed} delivered push(es)`);
  return { checked: done.length, removed, failed };
}
