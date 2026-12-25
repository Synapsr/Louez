import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import { nanoid } from "nanoid";

import {
  type Database,
  type Transaction,
  isPaymentReceiptSql,
  isStripeRefundPaymentSql,
  markReservationIds,
  paymentRefundOperations,
  payments,
  reservationActivity,
  reservations,
} from "@louez/db";

import { enqueueEffects } from "@louez/api/platform/effects";
import { closeLateFeeRequests } from "@louez/api/services/late-fee-records";
import { closeSessionsAfterRefundUndone } from "@louez/api/services/payment-records";

import { log } from "@/lib/evlog";
import { grossMinorOf } from "@/lib/reservations/payment-billing-facts";
import { fromStripeCents } from "@/lib/stripe";

import { type ProviderRefund, refundCountedByStripe, refundStateOf } from "./stripe-refund-stripe";
import { keptAfterRefunds } from "./util.kept-late-fees";

// The one writer of what Stripe says of a charge's refunds, whoever hears it: the
// sender of a refund operation (stripe-refund.ts) or the Connect webhook's
// `charge.refunded` and refund events (app/api/webhooks/stripe/connect/charge-refund.ts).
// In one transaction, under the reservation's row lock, then the operations' rows, then
// the payment's: the payment netted, one refund row per refund Stripe made, stated as
// Stripe states it (`pending` while on its way, counted as Stripe counts it; `completed`
// once it succeeded; `failed` when it failed), and the operation each refund answers
// stated as Stripe states its refund. The same refunds heard twice, or by both, in
// either order, write the same rows once.

/** Every transaction of a refund writer: no snapshot older than its locks. */
export const REFUND_TRANSACTION = { isolationLevel: "read committed" } as const;

/**
 * Locks the reservation's row: the first lock of every write about a refund. Its
 * `archivedAt` refuses a new request; a report of money that already moved applies
 * whatever it says.
 */
export async function lockRefundReservation(
  tx: Transaction,
  reservationId: string,
): Promise<{ readonly storeId: string; readonly archivedAt: Date | null } | null> {
  const [row] = await tx
    .select({ storeId: reservations.storeId, archivedAt: reservations.archivedAt })
    .from(reservations)
    .where(eq(reservations.id, reservationId))
    .for("update");
  return row ?? null;
}

export type RefundPaymentRecordInput = {
  originalPaymentId: string;
  stripeRefundId: string;
  amount: string | number;
  currency: string;
  type: "rental" | "deposit_return";
  paidAt: Date;
  notes?: string | null;
  /** Stripe's refund amount in minor units; derived from `amount` when absent. */
  grossMinor?: number;
  /**
   * As Stripe states the refund: `pending` while it is on its way (counted as Stripe
   * counts it, and a refund the archive waits for), `completed` once it succeeded,
   * `failed` for a refund Stripe reports failed or canceled before Louez wrote its row:
   * the row keeps that fact under the refund's id, and counts for nothing.
   */
  status?: "completed" | "pending" | "failed";
};

/**
 * Writes the row of a Stripe refund, once per refund of the reservation: a refund
 * already recorded keeps its row, whose id is answered. Called in a transaction that
 * holds the reservation's row lock, then the original payment's (the order of every
 * writer of a refund: reservation, refund operation, payment), by the one writer of
 * a charge's refunds below.
 */
export async function ensureRefundPaymentRecord(
  tx: Transaction,
  input: RefundPaymentRecordInput,
): Promise<string> {
  const originalPayment = await tx.query.payments.findFirst({
    where: eq(payments.id, input.originalPaymentId),
    columns: { reservationId: true },
  });
  if (!originalPayment) throw new Error("Original refund payment not found");

  // A row that is a refund (`isStripeRefundPaymentSql`), never the original payment the
  // oldest webhooks stamped with the refund's id.
  const existingRefund = await tx.query.payments.findFirst({
    where: and(
      eq(payments.reservationId, originalPayment.reservationId),
      eq(payments.stripeRefundId, input.stripeRefundId),
      isStripeRefundPaymentSql(),
    ),
    columns: { id: true },
  });
  if (existingRefund) return existingRefund.id;

  const refundPaymentId = nanoid();
  const amount = Number(input.amount).toFixed(2);
  await tx.insert(payments).values({
    id: refundPaymentId,
    reservationId: originalPayment.reservationId,
    amount,
    type: input.type,
    method: "stripe",
    status: input.status ?? "completed",
    stripeRefundId: input.stripeRefundId,
    // Lets the cash ledger add the refund back to the charge the webhook
    // brought down to its net amount. Readers that subtract refunds must skip
    // Stripe refund rows: that charge is already net.
    refundOfPaymentId: input.originalPaymentId,
    currency: input.currency,
    // The billing service gets this refund folded onto the payment it refunds,
    // never as a payment, so the row has no origin and no insurance share.
    grossMinor: input.grossMinor ?? grossMinorOf(amount, input.currency),
    insuranceShareMinor: 0,
    notes: input.notes ?? null,
    paidAt: input.paidAt,
    createdAt: input.paidAt,
    updatedAt: input.paidAt,
  });
  await markReservationIds(tx, [originalPayment.reservationId]);
  return refundPaymentId;
}

/**
 * The activity line of a refund row undone because Stripe reports its refund failed
 * or canceled (`metadata.kind`); the inbox's `refund_undone` reads it (packages/api
 * services/inbox.ts).
 */
export const REFUND_UNDONE_ACTIVITY = "refund_undone";

/**
 * The activity line of a refund Louez holds as failed that Stripe then listed as moving
 * money (`metadata.kind`): Louez keeps it failed, and the inbox's `refund_undone` asks a
 * person to look at it in Stripe.
 */
export const REFUND_FAILED_LISTED_ACTIVITY = "refund_failed_listed";

/** A deposit's money goes back as a deposit return; the rest as a rental refund. */
export const refundTypeOf = (paymentType: string): "rental" | "deposit_return" =>
  paymentType === "deposit" || paymentType === "deposit_capture" ? "deposit_return" : "rental";

export type RecordedRefundRow = {
  readonly refundId: string;
  readonly refundPaymentId: string;
  /** In the charge's currency. */
  readonly amount: number;
};

export type RecordedChargeRefunds = {
  /** The refund row of each refund Stripe counts (pending or succeeded), written now or before. */
  readonly rows: readonly RecordedRefundRow[];
  /**
   * The refund rows this write undid: recorded `completed` or `pending`, for a refund
   * Stripe now reports failed or canceled. Each is `failed` now.
   */
  readonly undone: readonly RecordedRefundRow[];
  /** What the store keeps of the charge. */
  readonly netMinor: number;
  /**
   * The outbox rows this write added: the credit notes owed for the refunds it saw
   * succeed (a row written completed, or a pending row made completed), and the
   * expiry of the rental's open sessions when a refund undone made the customer owe
   * less. Hand them to the dispatcher.
   */
  readonly effectIds: readonly string[];
  /** The operations this write settled, `succeeded` or `failed`. */
  readonly settledOperationIds: readonly string[];
};

/**
 * Brings the late fees kept from a payment down to what is left of it once refunded,
 * `netMinor` (`keptAfterRefunds`), in its transaction, under the reservation's lock. What
 * is given back of them is owed again. Counted from what each kept (`gross_minor`), so
 * the same refunds heard twice write the same rows, and a refund undone restores them.
 * Says whether it restored one: the customer owes less than before.
 */
async function netKeptLateFees(
  tx: Transaction,
  sourcePaymentId: string,
  netMinor: number,
  currency: string,
): Promise<boolean> {
  const kept = await tx
    .select({
      id: payments.id,
      amount: payments.amount,
      status: payments.status,
      grossMinor: payments.grossMinor,
    })
    .from(payments)
    .where(
      and(
        eq(payments.retainedFromPaymentId, sourcePaymentId),
        eq(payments.type, "late_fee"),
        inArray(payments.status, ["completed", "refunded"]),
      ),
    )
    .orderBy(asc(payments.createdAt), asc(payments.id))
    .for("update");
  const still = keptAfterRefunds(
    netMinor,
    kept.map((fee) => fee.grossMinor ?? grossMinorOf(fee.amount, currency) ?? 0),
  );
  let restored = false;
  for (const [index, fee] of kept.entries()) {
    const minor = still[index] ?? 0;
    const amount = fromStripeCents(minor, currency).toFixed(2);
    if (amount === fee.amount) continue;
    if (Number(amount) > Number(fee.amount)) restored = true;
    await tx
      .update(payments)
      .set({ amount, status: minor > 0 ? "completed" : "refunded", updatedAt: new Date() })
      .where(eq(payments.id, fee.id));
  }
  return restored;
}

/**
 * Writes what Stripe lists of a charge's refunds on the payment that holds its money.
 *
 * The payment is brought down to what the store keeps: the charge's captured amount
 * less every refund whose row counts (`completed`, or `pending` as Stripe counts it) once
 * this listing is merged in, each
 * counted once by its refund id. The figure comes from the rows, never from the listing
 * alone, so a listing older than what was recorded never moves the payment. Only
 * `amount` is netted: `gross_minor` keeps the charge amount (billing README Q7). A
 * payment found through its PaymentIntent gets the charge id it lacked (Q36).
 *
 * A refund whose metadata names an operation, or the refund an operation already
 * names, settles that operation in the same transaction: `succeeded` with its refund
 * and its row when Stripe states it succeeded, `failed` with Stripe's reason when
 * Stripe reports it failed or canceled. While Stripe states it pending (or awaiting an
 * action), the money follows Stripe's own count: its row is written `pending` and the
 * payment netted, as for a refund that succeeded; the row and the operation's stated
 * status wait, `pending`, until Stripe says it succeeded (or failed, which the failure
 * path undoes), and its credit note is owed from the transaction that sees it succeed.
 * A refund made in Stripe's own dashboard, with no operation, is written the same way: a
 * reservation with a refund still on its way is never taken for settled. An
 * operation of another payment or charge is left alone (its id was put on a refund by
 * hand); a refund that names none is recorded as every refund made in Stripe's
 * dashboard always was.
 *
 * What Louez records follows Stripe's final word, and never goes backwards: a refund
 * Stripe reports failed or canceled has a `failed` row under its id, the row written for
 * it made `failed` (an activity line names it) or, when none was written yet, a row
 * written `failed` that counts for nothing and owes no credit note; its operation is
 * `failed`. A failed refund is final at Stripe and in Louez: a `failed` row is never made
 * `completed` again, and a listing that shows it succeeded changes nothing but an
 * activity line, once, for a person to look at. A listing that shows it pending is
 * older than its failure, and changes nothing.
 */
export async function recordChargeRefunds(
  database: Database,
  input: {
    readonly paymentId: string;
    readonly reservationId: string;
    readonly chargeId: string;
    /** Upper case: the charge's. */
    readonly currency: string;
    readonly amountCapturedMinor: number;
    /** Every refund of the charge, as Stripe lists it now. */
    readonly refunds: readonly ProviderRefund[];
    /** Who heard it, for the invoicing log of each credit note. */
    readonly source: string;
  },
): Promise<RecordedChargeRefunds> {
  const { paymentId, chargeId, currency } = input;
  return database.transaction(async (tx) => {
    const reservation = await lockRefundReservation(tx, input.reservationId);
    if (!reservation) throw new Error(`reservation ${input.reservationId} not found`);

    const refundIds = input.refunds.map((refund) => refund.id);
    const namedOperationIds = input.refunds.flatMap((refund) =>
      refund.operationId ? [refund.operationId] : [],
    );
    const operationMatch = [
      ...(namedOperationIds.length > 0
        ? [inArray(paymentRefundOperations.id, namedOperationIds)]
        : []),
      ...(refundIds.length > 0 ? [inArray(paymentRefundOperations.stripeRefundId, refundIds)] : []),
    ];
    const operations =
      operationMatch.length > 0
        ? await tx
            .select({
              id: paymentRefundOperations.id,
              paymentId: paymentRefundOperations.paymentId,
              chargeId: paymentRefundOperations.stripeChargeId,
              status: paymentRefundOperations.status,
              refundType: paymentRefundOperations.refundType,
              notes: paymentRefundOperations.notes,
              stripeRefundId: paymentRefundOperations.stripeRefundId,
              refundPaymentId: paymentRefundOperations.refundPaymentId,
              amountMinor: paymentRefundOperations.amountMinor,
            })
            .from(paymentRefundOperations)
            .where(or(...operationMatch))
            .orderBy(asc(paymentRefundOperations.id))
            .for("update")
        : [];

    const [payment] = await tx
      .select({ type: payments.type, reservationId: payments.reservationId })
      .from(payments)
      .where(eq(payments.id, paymentId))
      .for("update");
    if (!payment || payment.reservationId !== input.reservationId) {
      throw new Error(`payment ${paymentId} not found on reservation ${input.reservationId}`);
    }
    // Every payment row of the reservation that holds this charge's money, locked by id:
    // a refund is reconciled on the row its operation or its own row names, whichever row
    // the event resolved to.
    const siblings = await tx
      .select({
        id: payments.id,
        type: payments.type,
        stampedRefundId: payments.stripeRefundId,
      })
      .from(payments)
      .where(
        and(
          eq(payments.reservationId, input.reservationId),
          or(eq(payments.id, paymentId), eq(payments.stripeChargeId, chargeId)),
          eq(payments.method, "stripe"),
          sql`${payments.type} <> 'deposit_hold'`,
          isPaymentReceiptSql(),
        ),
      )
      .orderBy(asc(payments.id))
      .for("update");
    const siblingIds = new Set(siblings.map((row) => row.id));
    /** The payment row the oldest webhooks stamped with this refund's id, if any. */
    const stampedOn = (refundId: string) =>
      siblings.find((row) => row.stampedRefundId === refundId)?.id ?? null;
    const typeOf = (id: string) => siblings.find((row) => row.id === id)?.type ?? payment.type;
    // The rows already written for these refunds, after the payment's.
    const existingRows =
      refundIds.length > 0
        ? await tx
            .select({
              id: payments.id,
              refundId: payments.stripeRefundId,
              status: payments.status,
              amount: payments.amount,
              refundOf: payments.refundOfPaymentId,
            })
            .from(payments)
            .where(
              and(
                eq(payments.reservationId, input.reservationId),
                inArray(payments.stripeRefundId, refundIds),
                isStripeRefundPaymentSql(),
              ),
            )
            .orderBy(asc(payments.id))
            .for("update")
        : [];
    const rowOf = (refund: ProviderRefund) =>
      existingRows.find((row) => row.refundId === refund.id) ?? null;

    // An operation of another payment or charge is never settled from this charge:
    // its id was put on a refund by hand.
    const ours = operations.filter(
      (operation) => siblingIds.has(operation.paymentId) && operation.chargeId === chargeId,
    );
    /** The operation a refund answers, when it is this payment's. */
    const operationOf = (refund: ProviderRefund) => {
      const operation =
        ours.find((candidate) => candidate.stripeRefundId === refund.id) ??
        ours.find(
          (candidate) => candidate.id === refund.operationId && candidate.stripeRefundId === null,
        );
      if (!operation && refund.operationId && !ours.some((o) => o.id === refund.operationId)) {
        const named = operations.find((candidate) => candidate.id === refund.operationId);
        if (named) {
          log.error({
            stripeRefund: {
              issue: "operation_of_another_charge",
              operationId: named.id,
              refundId: refund.id,
              chargeId,
            },
          });
        }
      }
      return operation ?? null;
    };

    const rows: RecordedRefundRow[] = [];
    const undone: RecordedRefundRow[] = [];
    /** What the undone refunds had given back: the types of their payments. */
    const undoneTypes = new Set<string>();
    const effectIds: string[] = [];
    const settledOperationIds: string[] = [];
    /** The payment row a refund gives money back from: its row's, its operation's, the one stamped with it, or the event's. */
    const originalOf = (
      refund: ProviderRefund,
      operation: (typeof ours)[number] | null,
      existing: (typeof existingRows)[number] | null,
    ) =>
      (existing?.refundOf && siblingIds.has(existing.refundOf) ? existing.refundOf : null) ??
      operation?.paymentId ??
      stampedOn(refund.id) ??
      paymentId;
    for (const refund of input.refunds) {
      const operation = operationOf(refund);
      const existing = rowOf(refund);
      const original = originalOf(refund, operation, existing);
      const state = refundStateOf(refund);
      // A report of it pending after its row was made `failed` is older than that row:
      // Stripe moves a refund from pending to failed, never back.
      if (state === "pending" && existing?.status === "failed") continue;
      // A failed refund is final in Louez: a listing that shows it succeeded, older or
      // not, changes nothing, and is named once for a person to look at.
      if (state === "succeeded" && existing?.status === "failed") {
        log.error({
          stripeRefund: { issue: "failed_refund_listed_as_succeeded", refundId: refund.id },
        });
        const [named] = await tx
          .select({ id: reservationActivity.id })
          .from(reservationActivity)
          .where(
            and(
              eq(reservationActivity.reservationId, input.reservationId),
              sql`JSON_UNQUOTE(JSON_EXTRACT(${reservationActivity.metadata}, '$.kind')) = ${REFUND_FAILED_LISTED_ACTIVITY}`,
              sql`JSON_UNQUOTE(JSON_EXTRACT(${reservationActivity.metadata}, '$.refundId')) = ${refund.id}`,
            ),
          )
          .limit(1);
        if (!named) {
          await tx.insert(reservationActivity).values({
            id: nanoid(),
            reservationId: input.reservationId,
            activityType: "payment_updated",
            metadata: {
              kind: REFUND_FAILED_LISTED_ACTIVITY,
              paymentId: existing.id,
              refundOfPaymentId: original,
              refundId: refund.id,
              refundStatus: refund.status,
            },
            createdAt: new Date(),
          });
        }
        continue;
      }
      if (state === "failed") {
        if (existing?.status === "completed" || existing?.status === "pending") {
          await tx
            .update(payments)
            .set({ status: "failed", updatedAt: new Date() })
            .where(eq(payments.id, existing.id));
          const amount = Number(existing.amount);
          undone.push({ refundId: refund.id, refundPaymentId: existing.id, amount });
          undoneTypes.add(typeOf(original));
          await tx.insert(reservationActivity).values({
            id: nanoid(),
            reservationId: input.reservationId,
            activityType: "payment_updated",
            metadata: {
              kind: REFUND_UNDONE_ACTIVITY,
              paymentId: existing.id,
              refundOfPaymentId: original,
              refundId: refund.id,
              refundStatus: refund.status,
              amount,
              currency,
            },
            createdAt: new Date(),
          });
        }
        if (!existing) {
          // Failed before Louez wrote a row of its own (also a refund the oldest webhooks
          // only stamped on its payment): the fact is kept under its id, in a row linked to
          // that payment, so an older listing that still shows it moving money never
          // counts it again. The stamped payment itself is left as it is.
          await ensureRefundPaymentRecord(tx, {
            originalPaymentId: original,
            stripeRefundId: refund.id,
            amount: fromStripeCents(refund.amount, currency),
            grossMinor: refund.amount,
            currency,
            type: operation?.refundType ?? refundTypeOf(typeOf(original)),
            notes: operation?.notes ?? null,
            paidAt: new Date(refund.created * 1000),
            status: "failed",
          });
        }
        if (operation && operation.status !== "failed") {
          await tx
            .update(paymentRefundOperations)
            .set({
              status: "failed",
              stripeRefundId: refund.id,
              failureCode: (refund.failureReason ?? refund.status ?? "failed").slice(0, 64),
              failureMessage: null,
              claimToken: null,
              claimedUntil: null,
              updatedAt: sql`NOW()`,
            })
            .where(eq(paymentRefundOperations.id, operation.id));
          settledOperationIds.push(operation.id);
        }
        continue;
      }

      // A refund the oldest webhooks stamped on its payment, with no row of its own: left
      // as it was recorded, counted as Stripe lists it.
      if (!existing && stampedOn(refund.id)) continue;
      const amount = fromStripeCents(refund.amount, currency);
      const refundPaymentId = await ensureRefundPaymentRecord(tx, {
        originalPaymentId: original,
        stripeRefundId: refund.id,
        amount,
        grossMinor: refund.amount,
        currency,
        type: operation?.refundType ?? refundTypeOf(typeOf(original)),
        notes: operation?.notes ?? null,
        paidAt: new Date(refund.created * 1000),
        status: state === "pending" ? "pending" : "completed",
      });
      // Stripe's word moves its row forward, never back: a pending refund that
      // succeeded is completed; a report of it pending after that is older.
      if (existing?.status === "pending" && state === "succeeded") {
        await tx
          .update(payments)
          .set({ status: "completed", updatedAt: new Date() })
          .where(eq(payments.id, existing.id));
      }
      rows.push({ refundId: refund.id, refundPaymentId, amount });
      // Its credit note is owed from the transaction that sees Stripe say it succeeded:
      // its row written completed, or its pending row made completed, once either way
      // (the row is locked). A refund still pending owes none yet, so an owed effect
      // never waits on it past the outbox's retention, and one that fails owes none.
      const completedNow = state === "succeeded" && (!existing || existing.status === "pending");
      if (completedNow) {
        effectIds.push(
          ...(await enqueueEffects(tx, reservation.storeId, [
            {
              type: "payment.refundCreditNote",
              reservationId: input.reservationId,
              payload: {
                storeId: reservation.storeId,
                reservationId: input.reservationId,
                paymentId: original,
                refundId: refundPaymentId,
                amount: amount.toFixed(2),
                source: input.source,
              },
            },
          ])),
        );
      }

      // Stripe made it and counts it: the row and the netting follow it at once, pending
      // or not. The operation's stated status waits for Stripe to say it succeeded, as
      // the row's status and the credit note do, and never goes back from `succeeded`.
      const stated =
        state === "succeeded" || operation?.status === "succeeded" ? "succeeded" : "pending";
      if (
        operation &&
        (operation.status !== stated || operation.refundPaymentId !== refundPaymentId)
      ) {
        if (refund.amount !== operation.amountMinor) {
          log.error({
            stripeRefund: {
              issue: "refund_amount_differs",
              operationId: operation.id,
              refundId: refund.id,
              operationMinor: operation.amountMinor,
              refundMinor: refund.amount,
            },
          });
        }
        await tx
          .update(paymentRefundOperations)
          .set({
            status: stated,
            stripeRefundId: refund.id,
            refundPaymentId,
            failureCode: null,
            failureMessage: null,
            // A pending one keeps its claim: its sender sets when it is looked up again.
            ...(stated === "succeeded" ? { claimToken: null, claimedUntil: null } : {}),
            updatedAt: sql`NOW()`,
          })
          .where(eq(paymentRefundOperations.id, operation.id));
        if (operation.refundPaymentId !== refundPaymentId) {
          await tx.insert(reservationActivity).values({
            id: nanoid(),
            reservationId: input.reservationId,
            activityType: "payment_updated",
            metadata: {
              refundOperationId: operation.id,
              paymentId: refundPaymentId,
              refundId: refund.id,
              amount,
              currency,
            },
            createdAt: new Date(),
          });
        }
        if (stated === "succeeded") settledOperationIds.push(operation.id);
      }
    }

    // What came off the charge, from the rows after this merge, on each of its payment
    // rows: each refund once, by its id, counted while its row of its own is `completed`
    // or `pending` (Stripe counts a pending refund),
    // on the row it gives money back from. A refund with no row of its own (one the
    // oldest webhooks stamped on its payment) counts as Stripe lists it. So a listing
    // applied after a newer one changes nothing.
    const listed = new Map(input.refunds.map((refund) => [refund.id, refund]));
    const recorded = await tx
      .select({
        refundId: payments.stripeRefundId,
        status: payments.status,
        grossMinor: payments.grossMinor,
        amount: payments.amount,
        refundOf: payments.refundOfPaymentId,
      })
      .from(payments)
      .where(
        and(
          eq(payments.reservationId, input.reservationId),
          isStripeRefundPaymentSql(),
          or(
            inArray(payments.refundOfPaymentId, [...siblingIds]),
            ...(refundIds.length > 0 ? [inArray(payments.stripeRefundId, refundIds)] : []),
          ),
        ),
      );
    const refundedOf = new Map<string, number>([[paymentId, 0]]);
    const add = (id: string, minor: number) =>
      refundedOf.set(id, (refundedOf.get(id) ?? 0) + minor);
    const recordedIds = new Set<string>();
    for (const row of recorded) {
      if (!row.refundId || recordedIds.has(row.refundId)) continue;
      recordedIds.add(row.refundId);
      // An older refund row with no link gives back the payment the event names.
      const of = row.refundOf && siblingIds.has(row.refundOf) ? row.refundOf : paymentId;
      add(of, 0);
      if (row.status !== "completed" && row.status !== "pending") continue;
      const minor =
        row.grossMinor ?? listed.get(row.refundId)?.amount ?? grossMinorOf(row.amount, currency);
      if (minor !== null) add(of, minor);
    }
    for (const refund of input.refunds) {
      if (recordedIds.has(refund.id) || !refundCountedByStripe(refund)) continue;
      add(originalOf(refund, operationOf(refund), null), refund.amount);
    }
    let netMinor = 0;
    let lateFeesRestored = false;
    for (const [id, refundedMinor] of refundedOf) {
      const net = Math.max(0, input.amountCapturedMinor - refundedMinor);
      if (id === paymentId) netMinor = net;
      await tx
        .update(payments)
        .set({
          amount: fromStripeCents(net, currency).toFixed(2),
          status: net > 0 ? "completed" : "refunded",
          stripeChargeId: sql`COALESCE(${payments.stripeChargeId}, ${chargeId})`,
          updatedAt: new Date(),
        })
        .where(eq(payments.id, id));
      if (await netKeptLateFees(tx, id, net, currency)) lateFeesRestored = true;
    }
    await markReservationIds(tx, [input.reservationId]);
    // A refund undone gives the money back to the store: the customer owes less, and
    // the sessions open now on what it refunded charge more than remains.
    const { storeId } = reservation;
    for (const type of undoneTypes) {
      effectIds.push(
        ...(await closeSessionsAfterRefundUndone(tx, storeId, input.reservationId, type)),
      );
    }
    if (lateFeesRestored && !undoneTypes.has("late_fee")) {
      effectIds.push(...(await closeLateFeeRequests(tx, storeId, input.reservationId)));
    }

    return { rows, undone, netMinor, effectIds, settledOperationIds };
  }, REFUND_TRANSACTION);
}
