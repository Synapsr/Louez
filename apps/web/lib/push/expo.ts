import "server-only";

import { and, eq, gte, inArray, sql } from "drizzle-orm";
import { z } from "zod";

import { db, nativePushTokens as tokens, storeMembers } from "@louez/db";

import { env } from "@/env";
import { providerSignal, throwIfEffectAborted } from "@/lib/api/effect-signal";
import { log } from "@/lib/evlog";
import type { NativePushData } from "@/lib/native/protocol";

const BATCH_SIZE = 100;
const FAILURE_LIMIT = 3;
const TIMEOUT_MS = 5_000;

const ticketSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("ok") }),
  z.object({
    status: z.literal("error"),
    details: z.object({ error: z.string().optional() }).optional(),
  }),
]);

type Device = Pick<typeof tokens.$inferSelect, "id" | "token" | "platform">;
type Message = { title: string; body: string; data: NativePushData };

async function sendBatch(devices: Device[], message: Message) {
  const signal = providerSignal();
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  try {
    const response = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(env.EXPO_ACCESS_TOKEN ? { Authorization: `Bearer ${env.EXPO_ACCESS_TOKEN}` } : {}),
      },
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

async function recordTickets(
  storeId: string,
  devices: Device[],
  tickets: z.infer<typeof ticketSchema>[],
) {
  const accepted: string[] = [];
  const gone: string[] = [];
  const failed: string[] = [];
  for (const [index, ticket] of tickets.entries()) {
    const id = devices[index].id;
    if (ticket.status === "ok") accepted.push(id);
    else if (ticket.details?.error === "DeviceNotRegistered") gone.push(id);
    else failed.push(id);
  }

  const rows = (ids: string[]) => and(eq(tokens.storeId, storeId), inArray(tokens.id, ids));
  if (accepted.length) {
    await db
      .update(tokens)
      .set({ failureCount: 0, lastSuccessAt: new Date() })
      .where(rows(accepted));
  }
  if (gone.length) await db.delete(tokens).where(rows(gone));
  if (failed.length) {
    await db
      .update(tokens)
      .set({ failureCount: sql`${tokens.failureCount} + 1` })
      .where(rows(failed));
    await db.delete(tokens).where(and(rows(failed), gte(tokens.failureCount, FAILURE_LIMIT)));
  }
}

/** One store's registered phones, checked against current membership at send time. */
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
      and(eq(storeMembers.userId, tokens.userId), eq(storeMembers.storeId, tokens.storeId)),
    )
    .where(eq(tokens.storeId, storeId));

  let sent = false;
  let error: string | undefined;
  for (let i = 0; i < devices.length; i += BATCH_SIZE) {
    const batch = devices.slice(i, i + BATCH_SIZE);
    await beforeSend();
    throwIfEffectAborted();
    const tickets = await sendBatch(batch, message);
    if (!tickets) {
      // A transport or configuration failure says nothing about individual tokens.
      error = "Expo push request failed";
      continue;
    }
    sent ||= tickets.some((ticket) => ticket.status === "ok");
    if (tickets.some((ticket) => ticket.status === "error")) {
      error = "Expo rejected one or more notifications";
    }
    try {
      await recordTickets(storeId, batch, tickets);
    } catch {
      // A retry after Expo accepted a push would notify the same phone twice.
      error = "Failed to record Expo push tickets";
    }
  }
  if (error) log.warn("notifications", error);
  return { sent, devices: devices.length, error };
}
