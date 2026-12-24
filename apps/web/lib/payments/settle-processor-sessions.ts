import "server-only";

import { and, eq, gt, isNotNull, lt, sql } from "drizzle-orm";

import { changeSystemReservationStatus } from "@louez/api/services/system-reservation-status";
import {
  db,
  isCheckoutSessionRow,
  markCheckoutSessionSettled,
  payments,
  reservations,
  storePaymentConnections,
  stores,
  unsettledCheckoutSession,
} from "@louez/db";

import { runReservationEffects } from "@/lib/billing/reservation-effects";
import { log } from "@/lib/evlog";
import { lookBefore, reachAfter } from "@/lib/reservations/abandoned-checkouts";
import { openedCheckoutSession } from "@/lib/reservations/checkout-session-account";
import {
  readCheckoutSessionState,
  recordCheckoutSessionExpiry,
  recordPaidCheckoutSession,
} from "@/lib/reservations/checkout-session-settlement";

import { closeProcessorDeposits, settleNotifiedDeposit } from "./settle-processor-deposits";

/**
 * The payment pages opened on a store's own processor. Some processors tell Louez when a
 * page changes (`/api/webhooks/payments`), some never do, and a customer who closes the
 * tab never comes back: so Louez also asks, every minute, until it knows.
 */

/** A page just opened is not worth asking about yet. */
const FIRST_LOOK_AFTER_MS = 45 * 1000;
const SESSIONS_PER_RUN = 25;
const RUN_BUDGET_MS = 15_000;

export type ProcessorSessionOutcome = "paid" | "closed" | "open";

const sessionColumns = {
  id: payments.id,
  reservationId: payments.reservationId,
  type: payments.type,
  origin: payments.origin,
  status: payments.status,
  checkoutSessionId: payments.checkoutSessionId,
  processor: payments.processor,
  stripeAccountId: payments.stripeAccountId,
  createdAt: payments.createdAt,
  storeId: stores.id,
  storeStripeAccountId: stores.stripeAccountId,
};

type ProcessorSessionRow = Awaited<ReturnType<typeof selectSessions>>[number];

const selectSessions = () =>
  db
    .select(sessionColumns)
    .from(payments)
    .innerJoin(reservations, eq(reservations.id, payments.reservationId))
    .innerJoin(stores, eq(stores.id, reservations.storeId));

/**
 * One page, read at its processor. Paid, it is recorded as the customer's return records
 * it, once. Closed, its row is cancelled and the reservation's history says so. The
 * booking of a storefront checkout is then cancelled when the page is past its lifetime;
 * before, it stays a while (`settleAbandonedCheckouts` cancels it later), since a customer
 * who gave up on one page may come back and pay on another. Past its lifetime, or with
 * `close`, a page still open is closed first. Before, what the customer agreed to is taken,
 * for a processor that waits for Louez to ask.
 */
async function settleProcessorSession(
  row: ProcessorSessionRow,
  { now, close = false }: { now: Date; close?: boolean },
): Promise<ProcessorSessionOutcome> {
  const session = openedCheckoutSession(row, {
    id: row.storeId,
    stripeAccountId: row.storeStripeAccountId,
  });
  if (!session) return "open";
  const overdue = row.createdAt < lookBefore(now);
  const read = await readCheckoutSessionState(session, {
    expire: close,
    overdue,
    take: row.status === "pending",
  });
  if (read.state === "complete") {
    const { status } = await recordPaidCheckoutSession({
      storeId: row.storeId,
      reservationId: row.reservationId,
      sessionId: session.sessionId,
    });
    return status === "completed" ? "paid" : "open";
  }
  if (read.state !== "expired") return "open";
  if (row.status === "pending") {
    await recordCheckoutSessionExpiry({
      reservationId: row.reservationId,
      paymentId: row.id,
      session: read.session,
    });
  } else {
    await markCheckoutSessionSettled(db, row.id);
  }
  if (overdue && isCheckoutSessionRow(row)) {
    await changeSystemReservationStatus(
      {
        reason: "checkout_abandoned",
        reservationId: row.reservationId,
        checkoutSessionId: session.sessionId,
      },
      runReservationEffects,
    );
  }
  return "closed";
}

/**
 * What a processor's event names: a page of one connection, a rental's or a deposit's. Null
 * when Louez opened none, or waits for nothing there.
 */
export async function settleNotifiedSession(
  connectionId: string,
  checkoutId: string,
  now = new Date(),
): Promise<ProcessorSessionOutcome | "settled" | "waiting" | null> {
  const [connection] = await db
    .select({
      storeId: storePaymentConnections.storeId,
      processor: storePaymentConnections.processor,
    })
    .from(storePaymentConnections)
    .where(eq(storePaymentConnections.id, connectionId));
  if (!connection) return null;
  const [row] = await selectSessions()
    .where(
      and(
        eq(reservations.storeId, connection.storeId),
        eq(payments.processor, connection.processor),
        eq(payments.checkoutSessionId, checkoutId),
        // One already recorded, or already over, has nothing left to learn.
        unsettledCheckoutSession,
      ),
    )
    .limit(1);
  if (row) return settleProcessorSession(row, { now });
  return settleNotifiedDeposit(connection.storeId, connection.processor, checkoutId);
}

/** The cron's pass: at most 25 pages a run, drawn at random, none taken after 15 seconds. */
export async function settleProcessorSessions({
  now = new Date(),
  clock = Date.now,
}: { now?: Date; clock?: () => number } = {}) {
  const deadline = clock() + RUN_BUDGET_MS;
  const rows = await selectSessions()
    .where(
      and(
        isNotNull(payments.processor),
        unsettledCheckoutSession,
        gt(payments.createdAt, reachAfter(now)),
        lt(payments.createdAt, new Date(now.getTime() - FIRST_LOOK_AFTER_MS)),
      ),
    )
    .orderBy(sql`RAND()`)
    .limit(SESSIONS_PER_RUN);
  const counts = { paid: 0, closed: 0, open: 0, failed: 0 };
  for (const row of rows) {
    if (clock() >= deadline) break;
    try {
      counts[await settleProcessorSession(row, { now })] += 1;
    } catch (error) {
      counts.failed += 1;
      log.error({
        payments: {
          event: "processor_session_unsettled",
          reservationId: row.reservationId,
          processor: row.processor,
          error: error instanceof Error ? error.message : String(error),
        },
      });
    }
  }
  return counts;
}

/**
 * Before a store's key goes: every page it may still be paid on is closed, and what is
 * left is counted, deposits included. While one stays, the key must stay too, or a payment
 * made there would never be seen, nor a deposit given back.
 */
export async function closeProcessorSessions(
  storeId: string,
  processor: string,
  now = new Date(),
): Promise<{ stillOpen: number }> {
  const rows = await selectSessions().where(
    and(
      eq(reservations.storeId, storeId),
      eq(payments.processor, processor),
      unsettledCheckoutSession,
      gt(payments.createdAt, reachAfter(now)),
    ),
  );
  let stillOpen = await closeProcessorDeposits(storeId, processor);
  for (const row of rows) {
    if ((await settleProcessorSession(row, { now, close: true })) === "open") stillOpen += 1;
  }
  return { stillOpen };
}
