import {
  db,
  isReservationChangeBusyError,
  type Database,
  type DatabaseOnConnection,
  invoicePayments,
  markReservation,
  payments,
  reservations,
  runReservationOnlyChange,
  type Transaction,
} from "@louez/db";
import type { StoreSettings } from "@louez/types";
import {
  currencyMinorDigits,
  exactMoneyDecimals,
  getLateFeeBalance,
  isStripeRefundRow,
  normalizeCurrency,
} from "@louez/utils";
import { and, asc, eq } from "drizzle-orm";

import {
  paymentRecordErrors,
  type DeletePaymentInput,
  type RecordDepositReturnInput,
  type RecordPaymentInput,
  type RecordRefundInput,
  type RefundBalance,
  type RefundCreditNoteStatus,
} from "../contracts/payment-records";
import { reservationErrors } from "../contracts/reservations";
import {
  raiseConfirmation,
  type ConfirmationPreview,
  type ConfirmationRefusal,
} from "../platform/confirmation";
import { enqueueEffects } from "../platform/effects";
import { readDepositBalance, readDepositToKeepFrom, takeFromDeposit } from "./deposit-returns";
import { closeLateFeeRequests, readLateFeeReservation } from "./late-fee-records";
import { enqueueRentalSessionsExpiry } from "./rental-sessions";
import type {
  PaymentRecordsPort,
  PaymentRefundsPort,
  RefundCreditNoteOutcome,
} from "../platform/ports";
import type { ApprovalPresentation } from "./approval-display";
import {
  deletePaymentPresentation,
  recordDepositReturnPresentation,
  recordPaymentPresentation,
  recordRefundPresentation,
} from "./approval-presentations";
import {
  currencyMinorOf,
  depositReturnAmount,
  fromHundredths,
  hundredthsOf,
  recordedPaymentAmount,
  type RecordedAmountVerdict,
  refundAmount,
  refusedWhateverTheCurrency,
  type RefundVerdict,
} from "./payment-amount";

/**
 * The payments a store records by hand, as an agent or the in-app assistant
 * asks: `record`, `recordDepositReturn`, `recordPaymentRefund` (the
 * dashboard's refund dialog too) and `remove`. Each runs in one
 * transaction under the reservation's lock (`runReservationOnlyChange`,
 * packages/db): it reads what its preview shows and binds, asks for the
 * confirmation in that transaction, then writes. Two writes of one
 * reservation run one after the other, and each reads what the other
 * committed: a deposit return reads the balance the one before it left.
 *
 * Each refuses what it would refuse whatever anyone answered (the amount,
 * the reservation's status, the deposit's balance, a Stripe payment) before
 * it asks, so nobody is asked to approve what cannot happen, and once it has
 * asked it only writes: a refusal never follows an approval carried out.
 *
 * Kept as the hand-written tools had it: no history line, and the refusals'
 * messages. A payment recorded, a deposit return and a refund write their
 * amounts in their own currency (`moneyIn`): the reservation's, or the
 * payment's for a refund. A deletion's preview still writes euros (`money`).
 */

/** Who writes, on which store, with which of the app's writers, and how the confirmation is asked. */
export interface PaymentWriteCaller<Port> {
  storeId: string;
  storeSettings: Pick<StoreSettings, "currency" | "tax"> | null;
  /** The app's writer (`ApiPorts.paymentRecords`, `ApiPorts.paymentRefunds`). */
  port: Port;
  /**
   * Asks for the confirmation in the write's transaction: null goes on, an
   * error stops. A new preview is recorded in that transaction, which then
   * commits. `presentation` is what a person reads first, built from the
   * preview's own values (services/approval-presentations.ts).
   */
  confirm: (
    tx: Transaction,
    confirmation: {
      preview: ConfirmationPreview;
      state: unknown;
      presentation?: ApprovalPresentation | null;
    },
  ) => Promise<ConfirmationRefusal | null>;
}

/** The payments recorded with the app's writer of a recorded payment. */
export type PaymentRecordsCaller = PaymentWriteCaller<PaymentRecordsPort>;

/**
 * A payment's writer, with the outbox's dispatch: a rental payment recorded, or
 * a refund deleted, expires the rental's open sessions.
 */
export interface PaymentRecordCaller extends PaymentRecordsCaller {
  /** Sends committed outbox rows (`ApiPorts.dispatchEffects`). Never throws. */
  dispatchEffects: (ids: readonly string[]) => void;
}

/**
 * An amount as the deletion's preview writes it: in euros, whatever the
 * payment's currency, as the hand-written tools did.
 */
export function money(amount: string | number): string {
  const value = typeof amount === "string" ? parseFloat(amount) : amount;
  return new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" }).format(value);
}

export type Outcome<T> =
  | { ok: true; value: T }
  | { ok: false; error: Error }
  | { ok: false; confirmation: ConfirmationRefusal };

/**
 * Runs `work` under the reservation's lock. A refusal returns rather than
 * throws, so its transaction commits what the confirmation recorded (a new
 * preview, a token spent); it is thrown once the transaction is over.
 */
export async function underReservationLock<T>(
  storeId: string,
  reservationId: string,
  work: (tx: Transaction) => Promise<Outcome<T>>,
): Promise<T> {
  return outcomeValue(await reservationLockOutcome(storeId, reservationId, work));
}

/**
 * `work` under the reservation's lock, as `underReservationLock` runs it, on the pool or
 * on `database` (one connection's), its outcome answered as it ended: nothing asked or
 * thrown yet but a busy reservation, for a caller that has something to end first (a
 * named lock, before the approval is asked on the pool). `outcomeValue` then ends it.
 */
export async function reservationLockOutcome<T>(
  storeId: string,
  reservationId: string,
  work: (tx: Transaction) => Promise<Outcome<T>>,
  database?: DatabaseOnConnection,
): Promise<Outcome<T>> {
  try {
    return await runReservationOnlyChange({ reservationId, storeId }, (tx) => work(tx), {
      database,
    });
  } catch (error) {
    if (isReservationChangeBusyError(error)) throw reservationErrors.busy(reservationId);
    throw error;
  }
}

/** What a transaction's outcome answers: its value, else the approval asked or the refusal thrown. */
export async function outcomeValue<T>(outcome: Outcome<T>): Promise<T> {
  if (outcome.ok) return outcome.value;
  if ("confirmation" in outcome) return raiseConfirmation(outcome.confirmation);
  throw outcome.error;
}

export const refused = (error: Error) => ({ ok: false as const, error });
export const unconfirmed = (confirmation: ConfirmationRefusal) => ({
  ok: false as const,
  confirmation,
});

async function lockedReservation(tx: Transaction, storeId: string, id: string) {
  const [row] = await tx
    .select({
      id: reservations.id,
      number: reservations.number,
      status: reservations.status,
      archivedAt: reservations.archivedAt,
    })
    .from(reservations)
    .where(and(eq(reservations.id, id), eq(reservations.storeId, storeId)));
  return row ?? null;
}

/**
 * The reservation's currency, frozen when it was created; the store's for a
 * reservation older than its own (`reservations.currency`): what a deleted
 * payment without a currency of its own is shown in.
 */
const currencyOf = (
  caller: Pick<PaymentRecordsCaller, "storeSettings">,
  reservation: { currency: string | null },
) => normalizeCurrency(reservation.currency, normalizeCurrency(caller.storeSettings?.currency));

/**
 * The billing facts the row will take (its currency, gross and insurance
 * share), computed by the app's writer under the reservation's lock from the
 * reservation, its lines and the store's settings as the call read them.
 * The write binds them with its preview, shows their currency, and hands the
 * writer these very values: a change between a preview and the call that
 * carries it out voids its token or approval when it changes the facts; one
 * that leaves them the same writes the same row, and does not.
 */
const factsOf = (
  tx: Transaction,
  caller: PaymentRecordsCaller,
  reservationId: string,
  input: { type: RecordPaymentInput["type"]; amount: string },
) =>
  caller.port.facts(tx, {
    reservationId,
    storeId: caller.storeId,
    storeSettings: caller.storeSettings,
    type: input.type,
    amount: input.amount,
  });

/** The notes a write records, shown with its preview when there are any. */
const notesOf = (notes: string | undefined) => (notes ? { notes } : {});

/**
 * What an amount is refused for whatever the reservation's currency: its
 * text (`refusedWhateverTheCurrency`), then a negative amount outside an
 * adjustment. Too many decimals wait for the currency, which names them.
 */
function recordTextRefusal(input: RecordPaymentInput): Error | null {
  if (refusedWhateverTheCurrency(input.amount, false)) return paymentRecordErrors.amountInvalid();
  if (input.amount.startsWith("-") && input.type !== "adjustment") {
    return paymentRecordErrors.negativeOutsideAdjustment();
  }
  return null;
}

/** The refusal of an amount `recordedPaymentAmount` judged, in the reservation's currency. */
function recordAmountRefusal(
  refusal: Exclude<RecordedAmountVerdict, { ok: true }>["refusal"],
  currency: string,
): Error {
  switch (refusal) {
    case "amount_invalid":
      return paymentRecordErrors.amountInvalid();
    case "negative_outside_adjustment":
      return paymentRecordErrors.negativeOutsideAdjustment();
    case "too_precise":
      return paymentRecordErrors.amountTooPrecise(currency, currencyMinorDigits(currency) ?? 0);
    case "currency_unsupported":
      return paymentRecordErrors.currencyNotSupported(currency);
  }
}

/** One row of a payment recorded: a late fee kept from several deposit payments has one for each. */
export interface PaymentPart {
  /** As its row holds it. */
  amount: string;
  retainedFromPaymentId: string | null;
}

/**
 * What a late fee paid or kept from the deposit is judged by, under the
 * reservation's lock: at most what is still owed for its late returns and,
 * with `fromDeposit`, what is left of the deposit held. Gives the refusal, or
 * its rows: one when it is paid apart, one per deposit payment it is kept from,
 * none above what that payment still holds (`takeFromDeposit`). The dashboard's
 * own payment action judges it here too.
 */
export async function judgeLateFeePayment(
  tx: Transaction,
  input: {
    storeId: string;
    reservationId: string;
    /** As its row will hold it. */
    amount: string;
    currency: string;
    fromDeposit: boolean;
  },
): Promise<{ ok: true; parts: PaymentPart[] } | { ok: false; error: Error }> {
  const { storeId, reservationId, amount, currency, fromDeposit } = input;
  const inCurrency = (value: string) => moneyIn(value, currency);
  const reservation = await readLateFeeReservation(tx, storeId, reservationId);
  const due = reservation ? Math.round(getLateFeeBalance(reservation, currency).due * 100) : 0;
  if (hundredthsOf(amount) > due) {
    return {
      ok: false,
      error: paymentRecordErrors.exceedsLateFee(fromHundredths(due), currency, inCurrency),
    };
  }
  if (!fromDeposit) return { ok: true, parts: [{ amount, retainedFromPaymentId: null }] };
  const { available, sources } = await readDepositToKeepFrom(tx, { id: reservationId, currency });
  const taken =
    hundredthsOf(amount) > available ? null : takeFromDeposit(hundredthsOf(amount), sources);
  if (!taken) {
    return {
      ok: false,
      error: paymentRecordErrors.exceedsDepositHeld(
        fromHundredths(available),
        currency,
        inCurrency,
      ),
    };
  }
  return {
    ok: true,
    parts: taken.map((part) => ({
      amount: fromHundredths(part.amount),
      retainedFromPaymentId: part.paymentId,
    })),
  };
}

/**
 * Records a payment received, or paid back as a negative adjustment. Its
 * amount has at most the decimals of the reservation's currency, which the
 * app's facts read under the lock (`currencyFit`): judged once that
 * currency is known, before anything is asked. A rental payment lowers what
 * the customer owes: the rental's open Checkout Sessions are expired
 * (`enqueueRentalSessionsExpiry`). A late fee is at most what is still owed for
 * them (`judgeLateFeePayment`), and closes their open payment link.
 */
export async function recordPayment(caller: PaymentRecordCaller, input: RecordPaymentInput) {
  const { storeId } = caller;
  const recorded = await underReservationLock(storeId, input.reservationId, async (tx) => {
    const reservation = await lockedReservation(tx, storeId, input.reservationId);
    if (!reservation) {
      return refused(
        recordTextRefusal(input) ?? paymentRecordErrors.reservationNotFound(input.reservationId),
      );
    }

    // Refused whatever anyone answers: before asking.
    const textRefusal = recordTextRefusal(input);
    if (textRefusal) return refused(textRefusal);
    if (reservation.status === "cancelled" || reservation.status === "rejected") {
      return refused(paymentRecordErrors.reservationClosed(reservation.status));
    }
    // The archive keeps its money as it is: a payment recorded now could leave a
    // deposit held, a balance due or money owed back that the archive would hide.
    if (reservation.archivedAt !== null) {
      return refused(paymentRecordErrors.reservationArchived(reservation.id, "record"));
    }

    const facts = await factsOf(tx, caller, reservation.id, input);
    const { currency } = facts;
    const verdict = recordedPaymentAmount(input.amount, input.type, currency);
    if (!verdict.ok) return refused(recordAmountRefusal(verdict.refusal, currency));
    const fromDeposit = input.fromDeposit === true;
    if (fromDeposit && input.type !== "late_fee") {
      return refused(
        paymentRecordErrors.exceedsDepositHeld("0.00", currency, (value) =>
          moneyIn(value, currency),
        ),
      );
    }
    const lateFee =
      input.type === "late_fee"
        ? await judgeLateFeePayment(tx, {
            storeId,
            reservationId: reservation.id,
            amount: verdict.amount,
            currency,
            fromDeposit,
          })
        : null;
    if (lateFee && !lateFee.ok) return refused(lateFee.error);
    // The reservation as read: one record, whatever case its id was sent in.
    const details = {
      reservationId: reservation.id,
      number: reservation.number,
      type: input.type,
      amount: input.amount,
      method: input.method,
      ...(fromDeposit ? { fromDeposit } : {}),
    };
    const refusal = await caller.confirm(tx, {
      preview: {
        summary: fromDeposit
          ? `Keep ${moneyIn(verdict.amount, currency)} of late fees from the deposit held on reservation #${reservation.number}.`
          : `Record a ${input.type} payment of ${moneyIn(verdict.amount, currency)} (${input.method}) on reservation #${reservation.number}.`,
        details: { ...details, ...notesOf(input.notes) },
      },
      state: { status: reservation.status, facts },
      presentation: recordPaymentPresentation(details, currency),
    });
    if (refusal) return unconfirmed(refusal);

    const paidAt = new Date();
    const parts = lateFee?.parts ?? [{ amount: input.amount, retainedFromPaymentId: null }];
    for (const { amount, retainedFromPaymentId } of parts) {
      await caller.port.insert(tx, {
        reservationId: reservation.id,
        storeId,
        type: input.type,
        method: input.method,
        amount,
        origin: "manual",
        paidAt,
        notes: input.notes ?? null,
        retainedFromPaymentId,
        // The facts are the whole payment's: each row of several holds its own share.
        facts:
          parts.length === 1 || facts.grossMinor === null
            ? facts
            : { ...facts, grossMinor: currencyMinorOf(amount, currency) },
      });
    }
    const effectIds =
      input.type === "late_fee"
        ? await closeLateFeeRequests(tx, storeId, reservation.id)
        : input.type === "rental" && Number(verdict.amount) > 0
          ? await enqueueRentalSessionsExpiry(tx, storeId, reservation.id)
          : [];
    return {
      ok: true,
      value: {
        effectIds,
        payment: {
          reservationId: reservation.id,
          number: reservation.number,
          type: input.type,
          amount: input.amount,
          method: input.method,
        },
      },
    };
  });
  caller.dispatchEffects(recorded.effectIds);
  return recorded.payment;
}

/** What a return is refused for whatever the reservation's currency: its text (`refusedWhateverTheCurrency`), or zero and below. */
function returnTextRefusal(input: RecordDepositReturnInput): Error | null {
  return refusedWhateverTheCurrency(input.amount, true)
    ? paymentRecordErrors.depositReturnAmountInvalid()
    : null;
}

/**
 * Records a deposit the store already gave back. Refused above the deposit
 * still held (`readDepositBalance`: received by hand or captured from a card
 * hold, less what was given back or asked back through Stripe), read under
 * the lock: the balance the preview binds is the one the refusal checks. Its
 * amount has at most the decimals of the reservation's currency, as a
 * payment recorded.
 */
export async function recordDepositReturn(
  caller: PaymentRecordsCaller,
  input: RecordDepositReturnInput,
) {
  const { storeId } = caller;
  return underReservationLock(storeId, input.reservationId, async (tx) => {
    const reservation = await lockedReservation(tx, storeId, input.reservationId);
    if (!reservation) {
      return refused(
        returnTextRefusal(input) ?? paymentRecordErrors.reservationNotFound(input.reservationId),
      );
    }
    // Refused whatever anyone answers: before asking.
    const textRefusal = returnTextRefusal(input);
    if (textRefusal) return refused(textRefusal);

    const facts = await factsOf(tx, caller, reservation.id, {
      type: "deposit_return",
      amount: input.amount,
    });
    const { currency } = facts;
    // The deposit still held, in hundredths of the reservation's currency, exact: never a
    // float that leaves €0.20 above €0.30 less €0.10.
    const balance = await readDepositBalance(tx, { id: reservation.id, currency });
    const returnable = fromHundredths(balance.returnable);
    const verdict = depositReturnAmount(input.amount, currency, balance.returnable);
    if (!verdict.ok) {
      switch (verdict.refusal) {
        case "amount_invalid":
          return refused(paymentRecordErrors.depositReturnAmountInvalid());
        case "too_precise":
          return refused(
            paymentRecordErrors.depositReturnAmountTooPrecise(
              currency,
              currencyMinorDigits(currency) ?? 0,
            ),
          );
        case "currency_unsupported":
          return refused(paymentRecordErrors.currencyNotSupported(currency));
        case "exceeds_balance":
          return refused(
            paymentRecordErrors.depositReturnExceedsBalance(
              {
                collected: fromHundredths(balance.collected),
                returned: fromHundredths(balance.returned),
                returnable,
              },
              (amount) => moneyIn(amount, currency),
            ),
          );
      }
    }

    // The reservation as read: one record, whatever case its id was sent in.
    const details = {
      reservationId: reservation.id,
      number: reservation.number,
      amount: input.amount,
      method: input.method,
      returnable,
    };
    const refusal = await caller.confirm(tx, {
      preview: {
        summary: `Record a deposit return of ${moneyIn(verdict.amount, currency)} (${input.method}) on reservation #${reservation.number}.`,
        details: { ...details, ...notesOf(input.notes) },
      },
      state: { returnable, facts },
      presentation: recordDepositReturnPresentation(details, currency, balance.returnable),
    });
    if (refusal) return unconfirmed(refusal);

    await caller.port.insert(tx, {
      reservationId: reservation.id,
      storeId,
      type: "deposit_return",
      method: input.method,
      amount: input.amount,
      origin: "deposit",
      paidAt: new Date(),
      notes: input.notes ?? null,
      facts,
    });
    return {
      ok: true,
      value: {
        reservationId: reservation.id,
        number: reservation.number,
        amount: input.amount,
        method: input.method,
      },
    };
  });
}

/** A payment of the store with its reservation, as the payment writes read it. */
function selectStorePayment(executor: Database | Transaction, storeId: string, id: string) {
  return executor
    .select({
      id: payments.id,
      reservationId: payments.reservationId,
      type: payments.type,
      amount: payments.amount,
      method: payments.method,
      status: payments.status,
      currency: payments.currency,
      paidAt: payments.paidAt,
      createdAt: payments.createdAt,
      refundOfPaymentId: payments.refundOfPaymentId,
      retainedFromPaymentId: payments.retainedFromPaymentId,
      stripeRefundId: payments.stripeRefundId,
      stripePaymentIntentId: payments.stripePaymentIntentId,
      stripeChargeId: payments.stripeChargeId,
      stripeCheckoutSessionId: payments.stripeCheckoutSessionId,
      number: reservations.number,
      reservationCurrency: reservations.currency,
      reservationArchivedAt: reservations.archivedAt,
    })
    .from(payments)
    .innerJoin(reservations, eq(payments.reservationId, reservations.id))
    .where(and(eq(payments.id, id), eq(reservations.storeId, storeId)));
}

/** A payment of the store with its reservation, read under that reservation's lock or before it. */
export async function storePayment(executor: Database | Transaction, storeId: string, id: string) {
  const [row] = await selectStorePayment(executor, storeId, id);
  return row ?? null;
}

type StorePayment = NonNullable<Awaited<ReturnType<typeof storePayment>>>;

/**
 * After a refund stops giving its money back (deleted, or undone at Stripe), under
 * the reservation's lock: the customer owes less for what it had refunded, so the
 * payment links and Checkout Sessions left open on it charge too much. Those of the
 * late fees when it refunded one, the rental's otherwise. Returns the outbox rows to
 * dispatch.
 */
export const closeSessionsAfterRefundUndone = (
  tx: Transaction,
  storeId: string,
  reservationId: string,
  refundedType: string | null,
): Promise<string[]> =>
  refundedType === "late_fee"
    ? closeLateFeeRequests(tx, storeId, reservationId)
    : enqueueRentalSessionsExpiry(tx, storeId, reservationId);

/** The type of a payment of the reservation, read under its lock; null when it is gone. */
export async function paymentTypeOf(
  tx: Transaction,
  reservationId: string,
  paymentId: string,
): Promise<string | null> {
  const [row] = await tx
    .select({ type: payments.type })
    .from(payments)
    .where(and(eq(payments.id, paymentId), eq(payments.reservationId, reservationId)));
  return row?.type ?? null;
}

/** Whether a payment has an invoice, or a refund its credit note, read under its lock. */
async function isPaymentInvoiced(tx: Transaction, paymentId: string): Promise<boolean> {
  // A locking read: an invoice issued while this write waited for the payment is seen.
  const [link] = await tx
    .select({ id: invoicePayments.id })
    .from(invoicePayments)
    .where(eq(invoicePayments.paymentId, paymentId))
    .limit(1)
    .for("update");
  return link !== undefined;
}

/**
 * Why a payment recorded by hand is not deleted, whoever asks (the dashboard, the API,
 * an agent), under the reservation's lock, then the payment's row: it has an invoice,
 * which only a credit note corrects, so it is refunded instead; or a late fee is kept
 * from it, whose own payment goes first. Null when it may be.
 */
export async function paymentDeletionRefusal(
  tx: Transaction,
  paymentId: string,
): Promise<"invoiced" | "keeps_late_fee" | null> {
  await tx
    .select({ id: payments.id })
    .from(payments)
    .where(eq(payments.id, paymentId))
    .for("update");
  if (await isPaymentInvoiced(tx, paymentId)) return "invoiced";
  const [kept] = await tx
    .select({ id: payments.id })
    .from(payments)
    .where(and(eq(payments.retainedFromPaymentId, paymentId), eq(payments.status, "completed")))
    .limit(1);
  return kept ? "keeps_late_fee" : null;
}

/**
 * Deletes a payment recorded by hand, and marks its reservation for the
 * billing service in the same transaction. A Stripe payment is refused, and so
 * is one that is invoiced or that a late fee is kept from
 * (`paymentDeletionRefusal`). A refund deleted no longer gives its money back:
 * the customer owes less, and the open Checkout Sessions of what it refunded
 * are expired (`closeSessionsAfterRefundUndone`).
 */
export async function deletePayment(caller: PaymentRecordCaller, input: DeletePaymentInput) {
  const { storeId } = caller;
  // Which reservation to lock; read again under its lock.
  const found = await storePayment(db, storeId, input.paymentId);
  if (!found) throw paymentRecordErrors.paymentNotFound(input.paymentId);

  const deleted = await underReservationLock(storeId, found.reservationId, async (tx) => {
    const payment = await storePayment(tx, storeId, input.paymentId);
    if (!payment) return refused(paymentRecordErrors.paymentNotFound(input.paymentId));
    // Refused whatever anyone answers: before asking.
    if (payment.method === "stripe")
      return refused(paymentRecordErrors.stripePaymentNotDeletable());
    // The archive never hides money owed: the reservation is restored first.
    if (payment.reservationArchivedAt !== null)
      return refused(paymentRecordErrors.reservationArchived(payment.reservationId, "delete"));

    const kept = await paymentDeletionRefusal(tx, payment.id);
    if (kept === "invoiced") return refused(paymentRecordErrors.invoicedNotDeletable());
    if (kept === "keeps_late_fee") return refused(paymentRecordErrors.depositKeepsLateFee());

    // The payment as read: one record, whatever case its id was sent in.
    const details = {
      paymentId: payment.id,
      number: payment.number,
      type: payment.type,
      amount: payment.amount,
      method: payment.method,
    };
    const refusal = await caller.confirm(tx, {
      preview: {
        summary: `Delete the ${payment.type} payment of ${money(payment.amount)} (${payment.method}) on reservation #${payment.number}.`,
        details,
      },
      state: { amount: payment.amount, status: payment.status },
      presentation: deletePaymentPresentation(details, {
        reservationId: payment.reservationId,
        // The payment's own currency, else its reservation's, else the store's.
        currency: normalizeCurrency(
          payment.currency,
          currencyOf(caller, { currency: payment.reservationCurrency }),
        ),
        recordedAt: payment.paidAt ?? payment.createdAt,
      }),
    });
    if (refusal) return unconfirmed(refusal);

    await tx
      .delete(payments)
      .where(and(eq(payments.id, payment.id), eq(payments.reservationId, payment.reservationId)));
    await markReservation(tx, { id: payment.reservationId, storeId });
    const effectIds = payment.refundOfPaymentId
      ? await closeSessionsAfterRefundUndone(
          tx,
          storeId,
          payment.reservationId,
          await paymentTypeOf(tx, payment.reservationId, payment.refundOfPaymentId),
        )
      : [];
    return {
      ok: true,
      value: {
        effectIds,
        payment: {
          paymentId: payment.id,
          reservationId: payment.reservationId,
          number: payment.number,
        },
      },
    };
  });
  caller.dispatchEffects(deleted.effectIds);
  return deleted.payment;
}

// --- A refund given by hand ------------------------------------------------------

/** The payments a refund may give back: money the store received, and a deposit it kept. */
const REFUNDABLE_TYPES: ReadonlySet<string> = new Set([
  "rental",
  "damage",
  "adjustment",
  "deposit_capture",
  "late_fee",
]);

/** The methods of a payment taken by hand: anything but Stripe. */
const MANUAL_METHODS: ReadonlySet<string> = new Set(["cash", "card", "transfer", "check", "other"]);

/**
 * An amount in its own currency, as the previews and refusals of a payment
 * recorded, a deposit return and a refund write it (`£30.00`, `¥1,500`):
 * with exactly the digits it holds (`exactMoneyDecimals`), as the
 * approval's page writes it, so the two never disagree. A euro amount with
 * its two decimals (`paymentAmount`) reads as `money` wrote it.
 */
export function moneyIn(amount: string, currency: string): string {
  const decimals = exactMoneyDecimals(amount, currency);
  return new Intl.NumberFormat("en", {
    style: "currency",
    currency,
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Number(amount));
}

/**
 * Why a payment cannot be refunded by hand, whatever the amount: a refund's
 * own row (one linked to another, or a Stripe refund, `isStripeRefundRow`),
 * a type that holds no money to give back, a payment not completed, a payment
 * taken through Stripe, or one of zero or below.
 */
function refundablePaymentRefusal(payment: StorePayment): Error | null {
  if (payment.refundOfPaymentId !== null || isStripeRefundRow(payment)) {
    return paymentRecordErrors.refundOfRefund();
  }
  if (!REFUNDABLE_TYPES.has(payment.type)) {
    return paymentRecordErrors.refundTypeNotRefundable(payment.type);
  }
  if (payment.status !== "completed") {
    return paymentRecordErrors.refundPaymentNotCompleted(payment.status);
  }
  if (!MANUAL_METHODS.has(payment.method)) return paymentRecordErrors.refundStripePayment();
  if (!(hundredthsOf(payment.amount) > 0)) return paymentRecordErrors.refundPaymentNotReceived();
  return null;
}

/** Where the refund's credit note stands, as the answer says it. */
export interface RefundCreditNote {
  status: RefundCreditNoteStatus;
  number: string | null;
}

/** What a refund given by hand answers: its row, the payment it gives back, its credit note. */
export interface RecordedPaymentRefund {
  refundId: string;
  paymentId: string;
  reservationId: string;
  number: string;
  amount: string;
  currency: string;
  method: RecordRefundInput["method"];
  creditNote: RefundCreditNote;
}

/** A refund's writer: who writes, with the app's refund writer, and the outbox's dispatch. */
export interface PaymentRefundCaller extends PaymentWriteCaller<PaymentRefundsPort> {
  /** Sends committed outbox rows (`ApiPorts.dispatchEffects`). Never throws. */
  dispatchEffects: (ids: readonly string[]) => void;
}

/** The refusal of an amount `refundAmount` judged, for the payment's currency and balance. */
function refundAmountRefusal(
  refusal: Exclude<RefundVerdict, { ok: true }>["refusal"],
  currency: string,
  balance: RefundBalance,
): Error {
  switch (refusal) {
    case "amount_invalid":
      return paymentRecordErrors.refundAmountInvalid();
    case "too_precise":
      return paymentRecordErrors.refundAmountTooPrecise(
        currency,
        currencyMinorDigits(currency) ?? 0,
      );
    case "currency_unsupported":
      return paymentRecordErrors.refundCurrencyNotSupported(currency);
    case "exceeds_refundable":
      return paymentRecordErrors.refundExceedsRefundable(balance, (amount) =>
        moneyIn(amount, currency),
      );
  }
}

/** The one attempt at the credit note after the commit, as the answer says it. */
async function attemptCreditNote(
  caller: PaymentRefundCaller,
  refund: { paymentId: string; refundId: string; amount: string },
  source: string,
): Promise<RefundCreditNote> {
  let outcome: RefundCreditNoteOutcome;
  try {
    outcome = await caller.port.creditNote({
      paymentId: refund.paymentId,
      refundId: refund.refundId,
      amount: refund.amount,
      source,
    });
  } catch (error) {
    outcome = { status: "failed", reason: error instanceof Error ? error.message : String(error) };
  }
  if (outcome.status === "issued") return { status: "issued", number: outcome.number };
  if (outcome.status === "not_applicable") return { status: "not_applicable", number: null };
  // Owed all the same: the outbox row added with the refund issues it.
  return { status: "pending", number: null };
}

/**
 * Records a refund the store gave by hand (cash, a card terminal, a
 * transfer, a cheque) against one payment: one positive `completed` row
 * pointing at that payment (`refundOfPaymentId`), with its own method, in
 * the payment's own currency; the payment keeps its amount. It moves no
 * money. The dashboard's refund dialog and `dashboard.payments.recordRefund`
 * both record through it (docs/domain/reservation-invariants.md, M8).
 *
 * Under the reservation's lock, then the payment's row: refused for a
 * payment that is not one the store took by hand and can give back
 * (`refundablePaymentRefusal`), for an amount its currency cannot hold
 * (`currencyFit`), and above the payment's amount less every completed
 * refund linked to it, read under that lock, so two refunds sent together
 * never pass it between them. The preview binds the payment's status and
 * amount and those refunds: one recorded between an approval and the call
 * that carries it out voids it.
 *
 * The credit note is owed by an outbox row added in the refund's own
 * transaction (`payment.refundCreditNote`): once committed, the writer tries
 * it once and says where it stands (`issued`, `pending`, `not_applicable`),
 * then hands the row to the outbox, which issues it if the attempt did not.
 * The invoicing issues one credit note per refund, whoever asks first.
 *
 * `reservationId`, when given (the dashboard's page), must be the payment's:
 * a payment of another reservation is not found.
 */
export async function recordPaymentRefund(
  caller: PaymentRefundCaller,
  input: RecordRefundInput & { reservationId?: string },
  options: { source: string },
): Promise<RecordedPaymentRefund> {
  const { storeId } = caller;
  // Refused whatever anyone answers, before anything is read: the text, and
  // zero and below. The currency is the payment's, read under the lock: too
  // many decimals are judged there, with the decimals it allows.
  if (refusedWhateverTheCurrency(input.amount, true)) {
    throw paymentRecordErrors.refundAmountInvalid();
  }
  const ofThisCall = (payment: StorePayment | null) =>
    payment && (!input.reservationId || payment.reservationId === input.reservationId)
      ? payment
      : null;
  // Which reservation to lock; read again under its lock.
  const found = ofThisCall(await storePayment(db, storeId, input.paymentId));
  if (!found) throw paymentRecordErrors.paymentNotFound(input.paymentId);

  const recorded = await underReservationLock(storeId, found.reservationId, async (tx) => {
    // The reservation's lock, then the payment's row: the order of every writer.
    const [locked] = await selectStorePayment(tx, storeId, input.paymentId).for("update");
    const payment = ofThisCall(locked ?? null);
    if (!payment || payment.reservationId !== found.reservationId) {
      return refused(paymentRecordErrors.paymentNotFound(input.paymentId));
    }
    // Refused whatever anyone answers: before asking.
    const paymentRefusal = refundablePaymentRefusal(payment);
    if (paymentRefusal) return refused(paymentRefusal);
    // Kept from the deposit and not invoiced, it is deleted: the deposit then goes back
    // whole. Invoiced, only a refund corrects it, with its credit note.
    if (payment.retainedFromPaymentId !== null && !(await isPaymentInvoiced(tx, payment.id))) {
      return refused(paymentRecordErrors.refundKeptFromDeposit());
    }
    // The archive never hides a refund: none starts until the reservation is restored.
    if (payment.reservationArchivedAt !== null) {
      return refused(paymentRecordErrors.reservationArchived(payment.reservationId, "refund"));
    }

    const refunds = await tx
      .select({ id: payments.id, amount: payments.amount })
      .from(payments)
      .where(and(eq(payments.refundOfPaymentId, payment.id), eq(payments.status, "completed")))
      .orderBy(asc(payments.id));
    const paid = hundredthsOf(payment.amount);
    const refunded = refunds.reduce((sum, row) => sum + hundredthsOf(row.amount), 0);
    const refundable = Math.max(0, paid - refunded);
    // The payment's own currency, else its reservation's, else the store's.
    const currency = normalizeCurrency(
      payment.currency,
      currencyOf(caller, { currency: payment.reservationCurrency }),
    );
    const inCurrency = (amount: string) => moneyIn(amount, currency);

    const verdict = refundAmount(input.amount, currency, refundable);
    if (!verdict.ok) {
      return refused(
        refundAmountRefusal(verdict.refusal, currency, {
          paid: fromHundredths(paid),
          refunded: fromHundredths(refunded),
          refundable: fromHundredths(refundable),
          currency,
        }),
      );
    }
    const { amount } = verdict;
    const notes = input.notes?.trim() || null;

    // The payment as read: one record, whatever case its id was sent in.
    const details = {
      paymentId: payment.id,
      reservationId: payment.reservationId,
      number: payment.number,
      amount,
      method: input.method,
    };
    const refusal = await caller.confirm(tx, {
      preview: {
        summary: `Record a refund of ${inCurrency(amount)} (${input.method}) of the ${payment.type} payment of ${inCurrency(payment.amount)} on reservation #${payment.number}.`,
        details: {
          ...details,
          currency,
          payment: { type: payment.type, amount: payment.amount, method: payment.method },
          alreadyRefunded: fromHundredths(refunded),
          refundableAfter: fromHundredths(refundable - hundredthsOf(amount)),
          ...(notes ? { notes } : {}),
        },
      },
      // In the currency's minor units (yen, cents): the payment's, its refunds', this one's.
      state: {
        refund: {
          amountMinor: currencyMinorOf(amount, currency),
          currency,
          method: input.method,
        },
        payment: { status: payment.status, amountMinor: currencyMinorOf(payment.amount, currency) },
        refunds: refunds.map((row) => ({
          id: row.id,
          amountMinor: currencyMinorOf(row.amount, currency),
        })),
      },
      presentation: recordRefundPresentation(details, {
        type: payment.type,
        amount: payment.amount,
        method: payment.method,
        currency,
        paidAt: payment.paidAt ?? payment.createdAt,
        paidHundredths: paid,
        refundedHundredths: refunded,
      }),
    });
    if (refusal) return unconfirmed(refusal);

    const { id } = await caller.port.insert(tx, {
      reservationId: payment.reservationId,
      storeId,
      paymentId: payment.id,
      type: payment.type === "deposit_capture" ? "deposit_return" : "rental",
      method: input.method,
      amount,
      currency,
      paidAt: new Date(),
      notes,
    });
    // Owed with the refund, in its transaction: a crash after the commit leaves it owed.
    const effectIds = await enqueueEffects(tx, storeId, [
      {
        type: "payment.refundCreditNote",
        reservationId: payment.reservationId,
        payload: {
          storeId,
          reservationId: payment.reservationId,
          paymentId: payment.id,
          refundId: id,
          amount,
          source: options.source,
        },
      },
    ]);
    return {
      ok: true,
      value: {
        effectIds,
        refund: {
          refundId: id,
          paymentId: payment.id,
          reservationId: payment.reservationId,
          number: payment.number,
          amount,
          currency,
          method: input.method,
        },
      },
    };
  });

  const { refund, effectIds } = recorded;
  const creditNote = await attemptCreditNote(caller, refund, options.source);
  caller.dispatchEffects(effectIds);
  return { ...refund, creditNote };
}
