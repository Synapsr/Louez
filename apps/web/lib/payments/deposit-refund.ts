import "server-only";

import { and, eq, inArray } from "drizzle-orm";
import { nanoid } from "nanoid";

import { paymentRecordErrors } from "@louez/api/contracts/payment-records";
import {
  currencyMinorOf,
  depositReturnAmount,
  fromHundredths,
  hundredthsOf,
} from "@louez/api/services/payment-amount";
import { readDepositBalance } from "@louez/api/services/deposit-returns";
import { payments, reservations } from "@louez/db";
import { ProcessorError, type ProcessorRefund, type RefundRequest } from "@louez/payments";
import { chargeableMinor, PROCESSOR_MANIFESTS } from "@louez/payments/manifests";
import { currencyMinorDigits, refundRowCounts } from "@louez/utils";

import { log } from "@/lib/evlog";
import { reservationCurrency } from "@/lib/reservations/payment-billing-facts";

import { type DepositRow, readDepositRows, writeUnderLock } from "./deposit-rows";
import { askProcessor } from "./processor-checkout";

/**
 * A deposit paid on the store's own processor, given back from Louez. The return is written
 * first, `pending`, with what it takes off the deposit; the processor is then asked, once.
 * An answer lost is never asked again: the processor's own list of refunds says whether it
 * made it (`settleDepositRefund`), and one it does not know after a while is given up, for
 * the store to ask again.
 */

/** Past this, a refund the processor does not list will not come. */
const LOST_AFTER_MS = 10 * 60 * 1000;

export type DepositRefundState = "given" | "pending" | "failed";

export interface DepositRefund {
  paymentId: string;
  /** As the row holds it. */
  amount: string;
  state: DepositRefundState;
}

/** A deposit's payment that a refund can be asked of, with what is left on it, in hundredths. */
async function readRefundable(
  executor: Parameters<typeof readDepositRows>[1],
  where: { reservationId: string; storeId: string },
): Promise<{ row: DepositRow; left: number } | null> {
  const rows = await readDepositRows(
    and(
      eq(payments.reservationId, where.reservationId),
      eq(reservations.storeId, where.storeId),
      inArray(payments.type, ["deposit", "deposit_return"]),
    ),
    executor,
  );
  const paid = rows.flatMap((row) => {
    const refundable = PROCESSOR_MANIFESTS[row.processor].deposit === "refund";
    if (row.type !== "deposit" || row.status !== "completed" || !refundable) return [];
    const back = rows
      .filter((refund) => refund.refundOfPaymentId === row.id)
      .filter((refund) =>
        refundRowCounts({ ...refund, method: "online", checkoutSessionId: refund.sessionId }),
      )
      .reduce((sum, { amount }) => sum + hundredthsOf(amount), 0);
    return [{ row, left: hundredthsOf(row.amount) - back }];
  });
  // One payment as a rule. A deposit left again after it was given back makes another.
  return paid.sort((a, b) => b.left - a.left)[0] ?? null;
}

/**
 * Gives part or all of the deposit back on the processor it was paid on. The amount is the
 * text typed, judged as a return recorded by hand. Throws the same refusals.
 */
export async function giveDepositBack(input: {
  storeId: string;
  /** The store's currency, for a reservation older than its own. */
  storeSettings: Parameters<typeof reservationCurrency>[1];
  reservationId: string;
  amount: string;
  notes: string | null;
  userId: string | null;
}): Promise<DepositRefund> {
  const id = nanoid();
  const written = await writeUnderLock(
    { ...input, id },
    async ({ tx, now, reservation, log: line }) => {
      if (reservation.archivedAt)
        throw paymentRecordErrors.reservationArchived(input.reservationId, "record");
      const currency = reservationCurrency(reservation.currency, input.storeSettings);
      const found = await readRefundable({ executor: tx }, input);
      if (!found) throw paymentRecordErrors.paymentNotFound(input.reservationId);
      const { row } = found;
      const balance = await readDepositBalance(tx, { id: input.reservationId, currency });
      const returnable = Math.min(balance.returnable, Math.max(0, found.left));
      const verdict = depositReturnAmount(input.amount, currency, returnable);
      const minor = verdict.ok ? currencyMinorOf(verdict.amount, currency) : 0;
      const whole = chargeableMinor(PROCESSOR_MANIFESTS[row.processor], minor, currency) === minor;
      if (!verdict.ok && verdict.refusal === "exceeds_balance") {
        const amounts = { ...balance, returnable };
        throw paymentRecordErrors.depositReturnExceedsBalance(
          {
            collected: fromHundredths(amounts.collected),
            returned: fromHundredths(amounts.returned),
            returnable: fromHundredths(amounts.returnable),
          },
          (amount) => `${amount} ${currency}`,
        );
      }
      if (!whole || (!verdict.ok && verdict.refusal === "too_precise")) {
        const decimals = whole ? currencyMinorDigits(currency) : 0;
        throw paymentRecordErrors.depositReturnAmountTooPrecise(currency, decimals);
      }
      if (!verdict.ok) throw paymentRecordErrors.depositReturnAmountInvalid();
      await tx.insert(payments).values({
        id,
        reservationId: input.reservationId,
        amount: verdict.amount,
        type: "deposit_return",
        method: "online",
        status: "pending",
        processor: row.processor,
        refundOfPaymentId: row.id,
        currency,
        grossMinor: minor,
        insuranceShareMinor: 0,
        origin: "deposit",
        notes: input.notes,
        createdAt: now,
        updatedAt: now,
      });
      await line(
        "payment_added",
        {
          type: "deposit_return",
          amount: Number(verdict.amount),
          currency,
          processor: row.processor,
        },
        input.userId,
      );
      return verdict.amount;
    },
  );
  if (written === undefined) throw paymentRecordErrors.reservationNotFound(input.reservationId);
  return { paymentId: id, amount: written, state: await askRefund(id) };
}

interface RefundOfDeposit {
  refund: DepositRow;
  request: RefundRequest;
}

/** The refund and the payment it gives back, as the processor knows it. */
async function readRefund(id: string): Promise<RefundOfDeposit | null> {
  const [refund] = await readDepositRows(eq(payments.id, id));
  if (!refund?.refundOfPaymentId) return null;
  const [deposit] = await readDepositRows(eq(payments.id, refund.refundOfPaymentId));
  if (!deposit?.sessionId || !deposit.processorPaymentId) return null;
  const currency = refund.currency ?? "EUR";
  return {
    refund,
    request: {
      checkoutId: deposit.sessionId,
      paymentId: deposit.processorPaymentId,
      currency,
      amountMinor: refund.grossMinor ?? currencyMinorOf(refund.amount, currency),
      reference: refund.id,
    },
  };
}

/** Asks for the refund, once, just after it was written. */
async function askRefund(id: string): Promise<DepositRefundState> {
  const asked = await readRefund(id);
  if (!asked) return "pending";
  const { refund, request } = asked;
  let answer: "accepted" | "refused" | "lost" = "accepted";
  try {
    await askProcessor(refund, async ({ refunds }, credentials) =>
      refunds?.give(credentials, request),
    );
  } catch (error) {
    const lost = !(error instanceof ProcessorError) || error.kind === "unavailable";
    answer = lost ? "lost" : "refused";
    log.error({
      payments: {
        event: "deposit_refund_failed",
        reservationId: refund.reservationId,
        processor: refund.processor,
        paymentId: id,
        lost,
        error: error instanceof Error ? error.message : String(error),
      },
    });
  }
  return followRefund(asked, answer);
}

/**
 * What the processor's list says of the refund. One it names is ours when Louez knows its
 * id, or when no other return has it and it is for the same amount: made on the processor's
 * site meanwhile, it gave the customer that money all the same.
 */
async function followRefund(
  { refund, request }: RefundOfDeposit,
  answer: "accepted" | "refused" | "lost",
): Promise<DepositRefundState> {
  let listed: readonly ProcessorRefund[] | null = null;
  try {
    listed = await askProcessor(
      refund,
      async ({ refunds }, credentials) => (await refunds?.list(credentials, request)) ?? [],
    );
  } catch (error) {
    log.warn({
      payments: {
        event: "deposit_refunds_unread",
        reservationId: refund.reservationId,
        processor: refund.processor,
        error: error instanceof Error ? error.message : String(error),
      },
    });
  }

  const state = await writeUnderLock(refund, async ({ tx, now }) => {
    const siblings = await tx
      .select({ id: payments.id, refundId: payments.processorPaymentId })
      .from(payments)
      .where(eq(payments.refundOfPaymentId, refund.refundOfPaymentId ?? ""));
    const own = siblings.find(({ id }) => id === refund.id)?.refundId;
    const others = new Set(siblings.map(({ refundId }) => refundId));
    const sameAmount = (listed ?? []).filter(
      ({ id, amountMinor }) => !others.has(id) && amountMinor === request.amountMinor,
    );
    const found = own
      ? listed?.find(({ id }) => id === own)
      : (sameAmount.find((candidate) => candidate.state !== "failed") ?? sameAmount[0]);

    const lost = refund.createdAt.getTime() < now.getTime() - LOST_AFTER_MS;
    // Not listed: refused, it was not made; accepted, it was, whatever the list forgets.
    const next: DepositRefundState =
      found?.state ??
      (answer === "refused"
        ? "failed"
        : answer === "accepted"
          ? listed
            ? "given"
            : "pending"
          : listed && lost && !own
            ? "failed"
            : "pending");
    await tx
      .update(payments)
      .set({
        // Refused as it was asked, the store was told: only one that fails later is looked at.
        status: next === "given" ? "completed" : answer === "refused" ? "cancelled" : next,
        processorPaymentId: found?.id,
        paidAt: next === "given" ? now : undefined,
        updatedAt: now,
      })
      .where(and(eq(payments.id, refund.id), eq(payments.status, "pending")));
    return next;
  });
  return state ?? "pending";
}

/** A refund whose answer was lost, or that the processor still works on. */
export async function settleDepositRefund(row: DepositRow): Promise<DepositRefundState> {
  const asked = await readRefund(row.id);
  return asked ? followRefund(asked, "lost") : "pending";
}
