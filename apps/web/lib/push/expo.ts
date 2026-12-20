import "server-only";

import { and, asc, count, eq, gt, inArray, lt, lte, notExists, or, sql } from "drizzle-orm";
import { z } from "zod";

import {
  db,
  nativePushDeliveries as deliveries,
  nativePushTickets as tickets,
  nativePushTokens as tokens,
  reservations,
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
/** Requests per run (the cron runs every five minutes): up to 10,000 tickets. */
const RECEIPT_PAGES_PER_RUN = 10;

/** The only verdict that removes a phone: its app is gone or its token was revoked. */
const DEVICE_NOT_REGISTERED = "DeviceNotRegistered";
/** The same message is refused again whenever it is sent: a retry would not help. */
const MESSAGE_TOO_BIG = "MessageTooBig";

const errorDetails = z.object({ error: z.string().optional() }).optional();

const ticketSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("ok"), id: z.string().min(1).max(64).optional() }),
  z.object({ status: z.literal("error"), details: errorDetails }),
]);

const receiptSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("ok") }),
  z.object({ status: z.literal("error"), details: errorDetails }),
]);

type Device = Pick<typeof tokens.$inferSelect, "id" | "userId" | "token" | "platform">;
type Ticket = z.infer<typeof ticketSchema>;
type Message = {
  title: string;
  body: string;
  data: NativePushData;
  /** Seconds Expo keeps trying a phone that is out of reach. */
  ttl: number;
};

let accessTokenWarned = false;

/**
 * Pushes go out without Expo's access token when it is unset, so a
 * self-hosted instance without the app needs nothing. Once the app is in use
 * (a phone registered or a push ticket waiting, or the app's association
 * variables set), the missing token is said once per process: production
 * turns on Expo's enhanced push security, which refuses a push without it.
 */
function warnIfAccessTokenMissing(inUse: boolean) {
  if (accessTokenWarned || env.EXPO_ACCESS_TOKEN) return;
  if (!inUse && !env.NATIVE_APP_IOS_APP_IDS && !env.NATIVE_APP_ANDROID_PACKAGE) return;
  accessTokenWarned = true;
  log.warn(
    "notifications",
    "EXPO_ACCESS_TOKEN is not set while the Louez app is in use: turn on Expo's enhanced push security for the project and set its access token, or anyone who learns a phone's push token can send it notifications.",
  );
}

/** Expo's access token, when set, as a bearer token on every request. */
const expoHeaders = () => ({
  "Content-Type": "application/json",
  ...(env.EXPO_ACCESS_TOKEN ? { Authorization: `Bearer ${env.EXPO_ACCESS_TOKEN}` } : {}),
});

async function sendBatch(
  devices: Device[],
  message: Message,
  /** The app icon badge of each recipient; left as it is when unknown. */
  badges: Map<string, number> | null,
): Promise<Ticket[] | null> {
  const signal = providerSignal();
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  try {
    const response = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: expoHeaders(),
      redirect: "error",
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      body: JSON.stringify(
        devices.map(({ token, platform, userId }) => ({
          to: token,
          ...message,
          sound: "default",
          // Only iOS sets the icon's number from a push; Android shows a dot.
          ...(platform === "android"
            ? { channelId: "reservations" }
            : {
                threadId: message.data.storeId,
                ...(badges ? { badge: badges.get(userId) ?? 0 } : {}),
              }),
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
 * removes one; any other refusal (a rate limit, the provider's credentials)
 * says nothing about the phone: it is counted, and the phone is owed the push,
 * which the outbox's retry sends with a back-off. An accepted push keeps its
 * ticket until its receipt is read (`collectNativePushReceipts`).
 */
function readTickets(devices: Device[], batch: Ticket[]) {
  const accepted: string[] = [];
  const gone: string[] = [];
  const failed: string[] = [];
  const owed: string[] = [];
  const pending: { id: string; deviceId: string }[] = [];
  for (const [index, ticket] of batch.entries()) {
    const { id: deviceId } = devices[index];
    if (ticket.status === "ok") {
      accepted.push(deviceId);
      if (ticket.id) pending.push({ id: ticket.id, deviceId });
    } else if (ticket.details?.error === DEVICE_NOT_REGISTERED) gone.push(deviceId);
    else {
      failed.push(deviceId);
      if (ticket.details?.error !== MESSAGE_TOO_BIG) owed.push(deviceId);
    }
  }
  return { accepted, gone, failed, owed, pending };
}

async function recordTickets({ accepted, gone, failed, pending }: ReturnType<typeof readTickets>) {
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
 * Each recipient's pending reservation requests, over every store they belong
 * to: the app icon badge, counted as the dashboard counts the requests of a
 * store (`pollReservations`, packages/api). One query for the whole push.
 */
async function pendingRequestCounts(userIds: string[]): Promise<Map<string, number>> {
  const rows = await db
    .select({ userId: storeMembers.userId, pending: count(reservations.id) })
    .from(storeMembers)
    .innerJoin(
      reservations,
      and(eq(reservations.storeId, storeMembers.storeId), eq(reservations.status, "pending")),
    )
    .where(inArray(storeMembers.userId, userIds))
    .groupBy(storeMembers.userId);
  return new Map(rows.map((row) => [row.userId, row.pending]));
}

/**
 * The phones of the store's current members, like web push: once the app is
 * allowed to notify, a phone gets the events of every store its user belongs
 * to (the link's `?store=` opens the right one), while the session that
 * registered it lasts.
 *
 * With the outbox row's id (`deliveryKey`), each phone that accepts the push
 * is recorded, and a phone the row already reached is skipped: the row's
 * retry sends only to the phones still owed it (`owed`), never twice to the
 * others.
 */
export async function sendNativePush(
  message: Message,
  beforeSend: () => Promise<void>,
  deliveryKey?: string,
): Promise<{
  /** A phone accepted it, now or on an earlier run of the outbox row. */
  sent: boolean;
  /** Phones tried in this run. */
  devices: number;
  /** Phones a retry should still send it to. */
  owed: number;
  error?: string;
}> {
  // Localify can run next dev against production data with outbound channels off.
  if (
    env.NODE_ENV === "development" &&
    env.NEXT_PUBLIC_APP_DOMAIN?.split(":")[0].endsWith(".localify")
  ) {
    return { sent: false, devices: 0, owed: 0 };
  }
  const { storeId } = message.data;
  const reached = deliveryKey
    ? and(eq(deliveries.effectId, deliveryKey), eq(deliveries.deviceId, tokens.id))
    : undefined;
  const devices = await db
    .select({
      id: tokens.id,
      userId: tokens.userId,
      token: tokens.token,
      platform: tokens.platform,
    })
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
    )
    .where(
      reached
        ? notExists(db.select({ deviceId: deliveries.deviceId }).from(deliveries).where(reached))
        : undefined,
    );

  warnIfAccessTokenMissing(devices.length > 0);
  let badges: Map<string, number> | null = null;
  if (devices.length) {
    try {
      badges = await pendingRequestCounts([...new Set(devices.map((device) => device.userId))]);
    } catch {
      // The push matters more than its badge: the app sets it once opened.
      log.warn("notifications", "Failed to count the app badge of a native push");
    }
  }

  let sent = false;
  if (deliveryKey) {
    const [earlier] = await db
      .select({ deviceId: deliveries.deviceId })
      .from(deliveries)
      .where(eq(deliveries.effectId, deliveryKey))
      .limit(1);
    sent = Boolean(earlier);
  }
  let owed = 0;
  let unrecorded = false;
  let error: string | undefined;
  for (let i = 0; i < devices.length; i += BATCH_SIZE) {
    const batch = devices.slice(i, i + BATCH_SIZE);
    await beforeSend();
    throwIfEffectAborted();
    const answer = await sendBatch(batch, message, badges);
    if (!answer) {
      // A transport or configuration failure says nothing about individual
      // tokens: every phone of the batch is still owed the push.
      error = "Expo push request failed";
      owed += batch.length;
      continue;
    }
    const verdicts = readTickets(batch, answer);
    sent ||= verdicts.accepted.length > 0;
    owed += verdicts.owed.length;
    if (verdicts.failed.length || verdicts.gone.length) {
      error = "Expo rejected one or more notifications";
    }
    if (deliveryKey && verdicts.accepted.length) {
      try {
        await db
          .insert(deliveries)
          .ignore()
          .values(verdicts.accepted.map((deviceId) => ({ effectId: deliveryKey, deviceId })));
      } catch {
        unrecorded = true;
        error = "Failed to record native push deliveries";
      }
    }
    try {
      await recordTickets(verdicts);
    } catch {
      error = "Failed to record Expo push tickets";
    }
  }
  // A retry cannot tell the phones that got it without their record: it would
  // notify them twice, so the phones still owed it lose it instead.
  if (unrecorded) owed = 0;
  if (error) log.warn("notifications", error);
  return { sent, devices: devices.length, owed, error };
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
 * unless it registered again since that push. A ticket Expo has no receipt
 * for yet is asked again at the next run; past Expo's day it is dropped
 * without asking. Each run goes through every due ticket, oldest first, a
 * page at a time, so tickets still waiting never hold back newer ones.
 */
export async function collectNativePushReceipts(): Promise<{
  checked: number;
  removed: number;
  failed: number;
  expired: number;
}> {
  // Expo no longer has their receipts: nothing left to ask.
  const [dropped] = await db
    .delete(tickets)
    .where(lt(tickets.createdAt, sql`NOW(3) - INTERVAL ${RECEIPT_LIFETIME_HOURS} HOUR`));
  const result = { checked: 0, removed: 0, failed: 0, expired: dropped.affectedRows };
  warnIfAccessTokenMissing(false);

  let after: { createdAt: Date; id: string } | undefined;
  for (let page = 0; page < RECEIPT_PAGES_PER_RUN; page += 1) {
    const due = await db
      .select({ id: tickets.id, deviceId: tickets.deviceId, createdAt: tickets.createdAt })
      .from(tickets)
      .where(
        and(
          lte(tickets.createdAt, sql`NOW(3) - INTERVAL ${RECEIPT_DELAY_MINUTES} MINUTE`),
          after
            ? or(
                gt(tickets.createdAt, after.createdAt),
                and(eq(tickets.createdAt, after.createdAt), gt(tickets.id, after.id)),
              )
            : undefined,
        ),
      )
      .orderBy(asc(tickets.createdAt), asc(tickets.id))
      .limit(RECEIPT_BATCH_SIZE);
    if (!due.length) break;
    warnIfAccessTokenMissing(true);

    const receipts = await fetchReceipts(due.map((ticket) => ticket.id));
    if (!receipts) {
      log.warn("notifications", "Expo push receipts request failed");
      break;
    }
    const done: string[] = [];
    for (const ticket of due) {
      const receipt = receipts[ticket.id];
      // Not ready yet: asked again at the next run.
      if (!receipt) continue;
      done.push(ticket.id);
      if (receipt.status === "ok") continue;
      if (receipt.details?.error !== DEVICE_NOT_REGISTERED) {
        result.failed += 1;
        continue;
      }
      const [removed] = await db
        .delete(tokens)
        .where(and(eq(tokens.id, ticket.deviceId), lte(tokens.registeredAt, ticket.createdAt)));
      result.removed += removed.affectedRows;
    }
    if (done.length) await db.delete(tickets).where(inArray(tickets.id, done));
    result.checked += done.length;
    if (due.length < RECEIPT_BATCH_SIZE) break;
    after = due[due.length - 1];
  }
  if (result.failed) log.warn("notifications", `Expo refused ${result.failed} delivered push(es)`);
  return result;
}
