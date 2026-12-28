import {
  type Database,
  isReservationChangeBusyError,
  paymentRefundOperations,
  paymentRequests,
  payments,
  reservationActivity,
  reservationLateFees,
  reservations,
  runReservationOnlyChange,
  type Transaction,
} from "@louez/db";
import {
  depositHoldRowKind,
  getLateFeeBalance,
  getLateFeesKeptFromDeposit,
  getRentalPaid,
  getRentalRemaining,
  getSettledPaymentAmount,
  isStripeRefundRow,
  type LateFeeAmountRow,
} from "@louez/utils";
import { and, count, eq, gt, inArray, sql } from "drizzle-orm";
import { nanoid } from "nanoid";

import {
  isArchivableReservationStatus,
  type ReservationArchiveBlocker,
} from "../contracts/reservation-archive";
import {
  reservationErrors,
  type ReservationArchiveChange,
  type ReservationStatus,
} from "../contracts/reservations";
import type { Transport } from "../platform/actor";
import type { ApiEventStore, ApiPorts } from "../platform/ports";

/**
 * The archive of closed reservations. The store takes a completed, cancelled,
 * rejected or declined reservation out of its daily list and its planning,
 * and puts it back. Nothing else changes: its status stays, and its amounts,
 * payments, deposit, refunds, documents and history stay as they were and
 * where they were read (the customer's page, the exports, the invoices, the
 * statistics, the API). Neither way writes, moves or removes money.
 *
 * A reservation enters the archive only when nothing about its money is open
 * (`archiveBlockers`): the archive never hides a balance due, a deposit held
 * or a refund on its way. The write decides on what it reads under the
 * reservation's lock (`runReservationOnlyChange`), which every payment,
 * deposit and refund writer of the reservation takes too: what it checked
 * cannot change before it commits. Leaving the archive asks nothing.
 */

/** A payment row as the archive's checks read it. */
export interface ArchivePaymentRow {
  id: string;
  type: string;
  status: string;
  amount: string;
  method: string;
  currency: string | null;
  refundOfPaymentId: string | null;
  retainedFromPaymentId: string | null;
  stripeRefundId: string | null;
  stripePaymentIntentId: string | null;
  stripeCheckoutSessionId: string | null;
  releaseOwedAt: Date | null;
  authorizationExpiresAt: Date | null;
}

/** Everything the archive's checks decide on. */
export interface ArchiveFacts {
  status: ReservationStatus;
  totalAmount: string;
  /** The reservation's currency, else the store's. */
  currency: string;
  depositStatus: string | null;
  depositAuthorizationExpiresAt: Date | null;
  payments: readonly ArchivePaymentRow[];
  /** What its late returns charged, owed apart from its total. */
  lateFees: readonly LateFeeAmountRow[];
  /** Payment requests sent to the customer, not paid, cancelled or expired. */
  openPaymentRequests: number;
  /** Refunds of online payments Stripe has not given its final word on. */
  pendingRefundOperations: number;
  /** Refunds of a rental extension's payment asked of Stripe and not confirmed. */
  pendingExtensionRefunds: number;
  /** The PaymentIntents Louez handed the customer to authorize the deposit with. */
  customerIntents: readonly ArchiveCustomerIntent[];
}

/** A PaymentIntent Louez handed the customer on the store's authorize-deposit page. */
export interface ArchiveCustomerIntent {
  paymentIntentId: string;
  createdAt: Date;
}

/**
 * How long a PaymentIntent handed to the customer for the deposit may still be
 * confirmed: the life of the link that opens its page (apps/web
 * lib/reservations/deposit-authorization-request.ts), counted from when it was handed.
 */
export const CUSTOMER_INTENT_CONFIRMABLE_MS = 7 * 24 * 60 * 60 * 1000;

/** An amount in whole hundredths, so sums of decimals compare exactly. */
const hundredths = (amount: number) => Math.round(amount * 100);

/** An authorization still valid at `now`: no expiry known, or one still ahead. */
const stillValid = (expiresAt: Date | null, now: Date) => !expiresAt || expiresAt > now;

/**
 * What keeps a reservation out of the archive, in the order of
 * `RESERVATION_ARCHIVE_BLOCKERS`; empty when it may enter it.
 *
 * - `open_status`: it is not closed.
 * - `balance_due`: a completed rental still owes part of its total, as the
 *   reservation's page reads it (`getRentalRemaining`); or part of its late
 *   fees (`getLateFeeBalance`); or a payment request
 *   (a balance, a damage or any other amount) is still open. A cancelled,
 *   rejected or declined reservation owes no rental.
 * - `deposit_held`: deposit money received, not given back nor kept for a late
 *   fee, as the cancellation's preview counts it; the reservation's card authorization
 *   while it is valid; a hold row Stripe holds or has not settled yet
 *   (`depositHoldRowKind`: unconfirmed, held, release pending); or a
 *   PaymentIntent handed to the customer for the deposit that they may still
 *   confirm (`CUSTOMER_INTENT_CONFIRMABLE_MS`), with no hold row for it but a
 *   failed one, which they may try again.
 * - `refund_pending`: a refund of an online payment without Stripe's final
 *   word (requested, unresolved or pending), a refund row still pending, or
 *   a rental extension's refund not confirmed.
 */
export function archiveBlockers(
  facts: ArchiveFacts,
  now: Date = new Date(),
): ReservationArchiveBlocker[] {
  const blockers: ReservationArchiveBlocker[] = [];
  if (!isArchivableReservationStatus(facts.status)) blockers.push("open_status");

  const rentalDue =
    facts.status === "completed" &&
    getRentalRemaining(facts, getRentalPaid(facts.payments, facts.currency), facts.currency) > 0;
  const lateFeeDue = getLateFeeBalance(facts, facts.currency).due > 0;
  if (rentalDue || lateFeeDue || facts.openPaymentRequests > 0) blockers.push("balance_due");

  const depositMoneyHeld =
    hundredths(getSettledPaymentAmount(facts.payments, "deposit")) -
      hundredths(getSettledPaymentAmount(facts.payments, "deposit_return")) -
      hundredths(
        getLateFeesKeptFromDeposit(
          facts.payments.filter((row) => row.type !== "late_fee" || keptFromDeposit(facts, row)),
        ),
      ) >
    0;
  const authorizationHeld =
    facts.depositStatus === "authorized" && stillValid(facts.depositAuthorizationExpiresAt, now);
  const holdRowOpen = facts.payments.some((row) => {
    const kind = depositHoldRowKind(row);
    if (kind === "unconfirmed") return true;
    return (
      (kind === "held" || kind === "release_pending") && stillValid(row.authorizationExpiresAt, now)
    );
  });
  // A hold row for the PaymentIntent says where it stands; a failed one may be tried again.
  const holdRowOf = (paymentIntentId: string) =>
    facts.payments.some((row) => {
      const kind = depositHoldRowKind(row);
      return row.stripePaymentIntentId === paymentIntentId && kind !== null && kind !== "failed";
    });
  const customerIntentOpen = facts.customerIntents.some(
    (intent) =>
      intent.createdAt.getTime() + CUSTOMER_INTENT_CONFIRMABLE_MS > now.getTime() &&
      !holdRowOf(intent.paymentIntentId),
  );
  if (depositMoneyHeld || authorizationHeld || holdRowOpen || customerIntentOpen) {
    blockers.push("deposit_held");
  }

  const refundRowPending = facts.payments.some(
    (row) => row.status === "pending" && (row.refundOfPaymentId !== null || isStripeRefundRow(row)),
  );
  if (facts.pendingRefundOperations > 0 || facts.pendingExtensionRefunds > 0 || refundRowPending) {
    blockers.push("refund_pending");
  }
  return blockers;
}

/** Whether a late fee is kept from a deposit received, not from the capture of a card hold. */
const keptFromDeposit = (facts: ArchiveFacts, fee: ArchivePaymentRow) =>
  facts.payments.some((row) => row.id === fee.retainedFromPaymentId && row.type === "deposit");

/** The reservation as `readArchiveBlockers` needs it, read by its caller. */
export type ArchiveReservationFacts = Pick<
  ArchiveFacts,
  "status" | "totalAmount" | "currency" | "depositStatus" | "depositAuthorizationExpiresAt"
> & { id: string };

/** Rows already read by the caller (e.g. `getReservation`) so `readArchiveBlockers` skips reading them twice. */
export interface PrefetchedArchiveRows {
  payments?: readonly ArchivePaymentRow[];
  lateFees?: readonly LateFeeAmountRow[];
  activity?: readonly {
    activityType: string;
    metadata: Record<string, unknown> | null;
    createdAt: Date;
  }[];
}

/**
 * What keeps the reservation out of the archive (`archiveBlockers`), read
 * from its payments, its payment requests and its refunds. `executor`: the
 * archive's transaction, under the reservation's lock, or the database for
 * a read that only shows them.
 */
export async function readArchiveBlockers(
  executor: Pick<Database, "select">,
  reservation: ArchiveReservationFacts,
  prefetched?: PrefetchedArchiveRows,
): Promise<ReservationArchiveBlocker[]> {
  const { id } = reservation;
  const prefetchedActivity = prefetched?.activity;
  const [paymentRows, lateFees, [requests], [operations], [extensions], intentLines] =
    await Promise.all([
      prefetched?.payments
        ? Promise.resolve(prefetched.payments)
        : executor
            .select({
              id: payments.id,
              type: payments.type,
              status: payments.status,
              amount: payments.amount,
              method: payments.method,
              currency: payments.currency,
              refundOfPaymentId: payments.refundOfPaymentId,
              retainedFromPaymentId: payments.retainedFromPaymentId,
              stripeRefundId: payments.stripeRefundId,
              stripePaymentIntentId: payments.stripePaymentIntentId,
              stripeCheckoutSessionId: payments.stripeCheckoutSessionId,
              releaseOwedAt: payments.releaseOwedAt,
              authorizationExpiresAt: payments.authorizationExpiresAt,
            })
            .from(payments)
            .where(eq(payments.reservationId, id)),
      prefetched?.lateFees
        ? Promise.resolve(prefetched.lateFees)
        : executor
            .select({
              amount: reservationLateFees.amount,
              cancelledAt: reservationLateFees.cancelledAt,
            })
            .from(reservationLateFees)
            .where(eq(reservationLateFees.reservationId, id)),
      executor
        .select({ count: count() })
        .from(paymentRequests)
        .where(
          and(
            eq(paymentRequests.reservationId, id),
            eq(paymentRequests.status, "pending"),
            // On the database's clock, as the payment page reads the link's expiry.
            gt(paymentRequests.expiresAt, sql`NOW()`),
          ),
        ),
      executor
        .select({ count: count() })
        .from(paymentRefundOperations)
        .where(
          and(
            eq(paymentRefundOperations.reservationId, id),
            inArray(paymentRefundOperations.status, ["requested", "unresolved", "pending"]),
          ),
        ),
      // A rental extension keeps its attempt in its history row
      // (apps/web lib/reservations/extension-service.ts): `refund_pending` until
      // Stripe confirms the refund of a payment it could not apply.
      prefetchedActivity
        ? Promise.resolve([
            {
              count: prefetchedActivity.filter(
                (entry) =>
                  entry.activityType === "modified" &&
                  entry.metadata?.kind === "rental_extension" &&
                  entry.metadata?.status === "refund_pending",
              ).length,
            },
          ])
        : executor
            .select({ count: count() })
            .from(reservationActivity)
            .where(
              and(
                eq(reservationActivity.reservationId, id),
                eq(reservationActivity.activityType, "modified"),
                sql`JSON_UNQUOTE(JSON_EXTRACT(${reservationActivity.metadata}, '$.kind')) = 'rental_extension'`,
                sql`JSON_UNQUOTE(JSON_EXTRACT(${reservationActivity.metadata}, '$.status')) = 'refund_pending'`,
              ),
            ),
      // The customer's own authorization of the deposit keeps the PaymentIntent Louez
      // handed them in a history line (apps/web lib/reservations/deposit-hold-writes.ts).
      prefetchedActivity
        ? Promise.resolve(
            prefetchedActivity.flatMap((entry) => {
              if (
                entry.activityType !== "payment_initiated" ||
                entry.metadata?.kind !== "deposit_customer_intent"
              ) {
                return [];
              }
              const paymentIntentId = entry.metadata.paymentIntentId;
              return typeof paymentIntentId === "string" && paymentIntentId.length > 0
                ? [{ paymentIntentId, createdAt: entry.createdAt }]
                : [];
            }),
          )
        : executor
            .select({
              paymentIntentId: sql<
                string | null
              >`JSON_UNQUOTE(JSON_EXTRACT(${reservationActivity.metadata}, '$.paymentIntentId'))`,
              createdAt: reservationActivity.createdAt,
            })
            .from(reservationActivity)
            .where(
              and(
                eq(reservationActivity.reservationId, id),
                eq(reservationActivity.activityType, "payment_initiated"),
                sql`JSON_UNQUOTE(JSON_EXTRACT(${reservationActivity.metadata}, '$.kind')) = 'deposit_customer_intent'`,
              ),
            ),
    ]);
  return archiveBlockers({
    ...reservation,
    payments: paymentRows,
    lateFees,
    openPaymentRequests: requests?.count ?? 0,
    pendingRefundOperations: operations?.count ?? 0,
    pendingExtensionRefunds: extensions?.count ?? 0,
    customerIntents: intentLines.flatMap((line) =>
      line.paymentIntentId
        ? [{ paymentIntentId: line.paymentIntentId, createdAt: line.createdAt }]
        : [],
    ),
  });
}

/** Who archives or restores, and where the app hears of it. */
export interface ArchiveCaller {
  storeId: string;
  /** The member who acts, written on the history line; null for none. */
  userId: string | null;
  transport: Transport;
  store: ApiEventStore;
  /** The store's currency, for a reservation created before it kept its own. */
  currency: string;
  ports: Pick<ApiPorts, "afterCommit">;
}

/** Who did it, on the history line, as a status change names it. */
const activityActor = (transport: Transport) =>
  transport === "rpc" ? "store_user" : transport === "mcp" ? "mcp" : "api";

/** Now, to the second: the column keeps no fraction, and the answer says what it keeps. */
const wholeSecondNow = () => new Date(Math.floor(Date.now() / 1000) * 1000);

async function readLocked(tx: Transaction, storeId: string, id: string) {
  const [row] = await tx
    .select({
      id: reservations.id,
      number: reservations.number,
      status: reservations.status,
      archivedAt: reservations.archivedAt,
      totalAmount: reservations.totalAmount,
      currency: reservations.currency,
      depositStatus: reservations.depositStatus,
      depositAuthorizationExpiresAt: reservations.depositAuthorizationExpiresAt,
    })
    .from(reservations)
    .where(and(eq(reservations.id, id), eq(reservations.storeId, storeId)));
  if (!row) throw reservationErrors.notFound(id);
  return row;
}

/**
 * Archives or restores the reservation, under its lock. One already where
 * the call asks is answered as it is (`changed: false`), with nothing written.
 * A refusal is thrown inside the transaction, which rolls back: nothing of it
 * remains.
 */
async function moveArchive(
  caller: ArchiveCaller,
  id: string,
  to: "archived" | "restored",
): Promise<ReservationArchiveChange> {
  const { storeId } = caller;
  let change: ReservationArchiveChange;
  try {
    change = await runReservationOnlyChange({ reservationId: id, storeId }, async (tx) => {
      const locked = await readLocked(tx, storeId, id);
      const unchanged = {
        id,
        number: locked.number,
        status: locked.status,
        archivedAt: locked.archivedAt,
        changed: false,
      };
      if (to === "archived" ? locked.archivedAt !== null : locked.archivedAt === null) {
        return unchanged;
      }
      if (to === "archived") {
        const blockers = await readArchiveBlockers(tx, {
          id,
          status: locked.status,
          totalAmount: locked.totalAmount,
          currency: locked.currency ?? caller.currency,
          depositStatus: locked.depositStatus,
          depositAuthorizationExpiresAt: locked.depositAuthorizationExpiresAt,
        });
        if (blockers.length > 0) throw reservationErrors.notArchivable(id, locked.status, blockers);
      }

      const now = wholeSecondNow();
      const archivedAt = to === "archived" ? now : null;
      // The archive is no column the billing snapshots read: no mark (DL-13).
      // `updatedAt` stays: nothing of the booking changed, and its stored
      // contract, dated against it, stays current.
      await tx
        .update(reservations)
        .set({ archivedAt })
        .where(and(eq(reservations.id, id), eq(reservations.storeId, storeId)));
      await tx.insert(reservationActivity).values({
        id: nanoid(),
        reservationId: id,
        userId: caller.userId,
        activityType: to,
        metadata: { actor: activityActor(caller.transport), status: locked.status },
        createdAt: now,
      });
      return { ...unchanged, archivedAt, changed: true };
    });
  } catch (error) {
    if (isReservationChangeBusyError(error)) throw reservationErrors.busy(id);
    throw error;
  }

  if (change.changed) {
    try {
      caller.ports.afterCommit({
        type: "reservation.archiveChanged",
        store: caller.store,
        reservationId: id,
      });
    } catch (error) {
      console.error("A reservation effect failed after its commit:", error);
    }
  }
  return change;
}

/** Takes a closed reservation, with nothing about its money open, into the archive. */
export const archiveReservation = (caller: ArchiveCaller, id: string) =>
  moveArchive(caller, id, "archived");

/** Takes an archived reservation out of the archive, as it was. */
export const restoreReservation = (caller: ArchiveCaller, id: string) =>
  moveArchive(caller, id, "restored");
