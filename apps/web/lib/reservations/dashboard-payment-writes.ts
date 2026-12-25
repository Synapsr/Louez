import { and, eq } from "drizzle-orm";

import {
  closeSessionsAfterRefundUndone,
  paymentDeletionRefusal,
  paymentTypeOf,
} from "@louez/api/services/payment-records";
import {
  type Transaction,
  markReservation,
  payments,
  reservationItems,
  reservations,
  runReservationOnlyChange,
} from "@louez/db";
import type { StoreSettings } from "@louez/types";

import type { ReservationTotalsInput } from "@/lib/billing-sync/money";
import {
  type RecordedPaymentFacts,
  type RecordedPaymentType,
  grossMinorOf,
  recordedPaymentFacts,
  reservationCurrency,
} from "@/lib/reservations/payment-billing-facts";

// The payment writes of the dashboard's reservation actions. The payment
// procedures (packages/api services/payment-records.ts) record through
// `insertRecordedPayment`, lent as `ApiPorts.paymentRecords`. Each one writes its
// rows and marks the reservation for the billing service in one transaction
// (louez-billing docs/api, README §5.2). Stripe calls stay with the caller, before
// the transaction. A deposit hold, its capture and
// its release are written by lib/reservations/deposit-hold-writes.ts.

type TotalsSettings = Pick<StoreSettings, "currency" | "tax"> | null;
type RecordedPaymentMethod = "cash" | "card" | "transfer" | "check" | "other";
type ReservationRef = { readonly reservationId: string; readonly storeId: string };

async function loadTotalsInput(
  tx: Transaction,
  ref: ReservationRef,
  storeSettings: TotalsSettings,
  withItems: boolean,
): Promise<ReservationTotalsInput> {
  const [reservation] = await tx
    .select({
      createdAt: reservations.createdAt,
      currency: reservations.currency,
      source: reservations.source,
      totalAmount: reservations.totalAmount,
      subtotalAmount: reservations.subtotalAmount,
      depositAmount: reservations.depositAmount,
      deliveryFee: reservations.deliveryFee,
      discountAmount: reservations.discountAmount,
      subtotalExclTax: reservations.subtotalExclTax,
      taxAmount: reservations.taxAmount,
      tulipInsuranceAmount: reservations.tulipInsuranceAmount,
    })
    .from(reservations)
    .where(and(eq(reservations.id, ref.reservationId), eq(reservations.storeId, ref.storeId)));
  if (!reservation) throw new Error("errors.reservationNotFound");

  const items = withItems
    ? await tx
        .select({
          productId: reservationItems.productId,
          taxRate: reservationItems.taxRate,
          totalPrice: reservationItems.totalPrice,
        })
        .from(reservationItems)
        .where(eq(reservationItems.reservationId, ref.reservationId))
    : [];
  return { reservation, storeSettings, items };
}

export type RecordedPaymentInput = ReservationRef & {
  readonly id: string;
  readonly storeSettings: TotalsSettings;
  readonly type: RecordedPaymentType;
  readonly method: RecordedPaymentMethod;
  /** As stored, `decimal(10,2)`. */
  readonly amount: string;
  /** `deposit` for a deposit given back, `manual` otherwise. */
  readonly origin: "manual" | "deposit";
  readonly paidAt: Date;
  readonly notes: string | null;
  /** A late fee kept from the deposit: the deposit payment it is kept from. */
  readonly retainedFromPaymentId?: string | null;
};

/**
 * The billing facts a payment recorded by hand takes (contract Q4, Q7): its
 * currency, gross and insurance share, read from the reservation and its
 * lines in the caller's transaction. Writes nothing. The payment procedures
 * bind them with their preview, then hand them back to
 * `insertRecordedPaymentWithFacts`, so the row holds what was approved.
 */
export async function recordedPaymentFactsOf(
  tx: Transaction,
  input: ReservationRef & {
    readonly storeSettings: TotalsSettings;
    readonly type: RecordedPaymentType;
    readonly amount: string;
  },
): Promise<RecordedPaymentFacts> {
  const totals = await loadTotalsInput(tx, input, input.storeSettings, input.type === "rental");
  return recordedPaymentFacts({ type: input.type, amount: input.amount, totals });
}

/** A payment recorded by hand with the billing facts it was bound to, and the reservation's mark. */
export async function insertRecordedPaymentWithFacts(
  tx: Transaction,
  input: Omit<RecordedPaymentInput, "storeSettings"> & { readonly facts: RecordedPaymentFacts },
): Promise<void> {
  const { facts } = input;
  await tx.insert(payments).values({
    id: input.id,
    reservationId: input.reservationId,
    amount: input.amount,
    type: input.type,
    method: input.method,
    status: "completed",
    paidAt: input.paidAt,
    notes: input.notes,
    retainedFromPaymentId: input.retainedFromPaymentId ?? null,
    currency: facts.currency,
    grossMinor: facts.grossMinor,
    insuranceShareMinor: facts.insuranceShareMinor,
    origin: input.origin,
  });
  await markReservation(tx, { id: input.reservationId, storeId: input.storeId });
}

/**
 * Inserts a payment the store records by hand, in the reservation's currency
 * rather than the column's EUR default (contract Q4), with its billing facts.
 */
export async function insertRecordedPayment(
  tx: Transaction,
  input: RecordedPaymentInput,
): Promise<void> {
  const facts = await recordedPaymentFactsOf(tx, input);
  await insertRecordedPaymentWithFacts(tx, { ...input, facts });
}

export type ManualRefundInput = ReservationRef & {
  readonly id: string;
  readonly storeSettings: TotalsSettings;
  readonly reservationCurrency: string | null;
  readonly original: {
    readonly id: string;
    readonly currency: string | null;
  };
  readonly type: "rental" | "deposit_return";
  readonly method: RecordedPaymentMethod;
  readonly amount: string;
  readonly paidAt: Date;
  readonly notes: string | null;
};

/**
 * Inserts a refund the store gives by hand. It is folded onto the payment it
 * refunds and never sent as a payment, so it has no insurance share. It keeps the
 * currency of the payment it refunds, even the EUR default of an older manual
 * row: its credit note takes this currency and must match that payment's invoice.
 * The billing service is unaffected: the snapshot builder takes a non-Stripe
 * payment's currency from the reservation (contract Q4) and reads only the
 * refund's amount.
 */
export async function insertManualRefund(tx: Transaction, input: ManualRefundInput): Promise<void> {
  const currency =
    input.original.currency ?? reservationCurrency(input.reservationCurrency, input.storeSettings);
  await tx.insert(payments).values({
    id: input.id,
    reservationId: input.reservationId,
    amount: input.amount,
    type: input.type,
    method: input.method,
    status: "completed",
    refundOfPaymentId: input.original.id,
    currency,
    grossMinor: grossMinorOf(input.amount, currency),
    insuranceShareMinor: 0,
    origin: "manual",
    notes: input.notes,
    paidAt: input.paidAt,
    createdAt: input.paidAt,
    updatedAt: input.paidAt,
  });
  await markReservation(tx, { id: input.reservationId, storeId: input.storeId });
}

/**
 * Deletes a recorded payment, under the reservation's lock; its lines go back to 0
 * in the service (fees.md §10.1). A refund deleted no longer gives its money back:
 * the customer owes less, and the open Checkout Sessions of what it refunded are
 * expired (`closeSessionsAfterRefundUndone`). Returns the outbox rows to dispatch, or why
 * nothing was deleted: an archived reservation keeps its payments, as the archive
 * never hides money owed, and `paymentDeletionRefusal` says which others stay.
 */
export async function deleteRecordedPayment(
  input: ReservationRef & { readonly paymentId: string },
): Promise<{ readonly error: string } | { readonly effectIds: string[] }> {
  return runReservationOnlyChange(
    { reservationId: input.reservationId, storeId: input.storeId },
    async (tx) => {
      const [reservation] = await tx
        .select({ archivedAt: reservations.archivedAt })
        .from(reservations)
        .where(
          and(eq(reservations.id, input.reservationId), eq(reservations.storeId, input.storeId)),
        );
      if (reservation?.archivedAt) return { error: "errors.reservationArchived" };
      const kept = await paymentDeletionRefusal(tx, input.paymentId);
      if (kept) {
        return {
          error: kept === "invoiced" ? "errors.paymentInvoiced" : "errors.lateFee.depositKeepsFee",
        };
      }
      const [deleted] = await tx
        .select({ refundOfPaymentId: payments.refundOfPaymentId })
        .from(payments)
        .where(
          and(eq(payments.id, input.paymentId), eq(payments.reservationId, input.reservationId)),
        );
      await tx
        .delete(payments)
        .where(
          and(eq(payments.id, input.paymentId), eq(payments.reservationId, input.reservationId)),
        );
      await markReservation(tx, { id: input.reservationId, storeId: input.storeId });
      const effectIds = deleted?.refundOfPaymentId
        ? await closeSessionsAfterRefundUndone(
            tx,
            input.storeId,
            input.reservationId,
            await paymentTypeOf(tx, input.reservationId, deleted.refundOfPaymentId),
          )
        : [];
      return { effectIds };
    },
  );
}
