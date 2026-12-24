import {
  type Database,
  invoicePayments,
  invoices,
  payments,
  reservationLateFees,
  type Transaction,
} from "@louez/db";
import { isStripeRefundRow } from "@louez/utils";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";

import {
  type InvoicedLateFee,
  lateFeeRatesToInvoice,
  lateFeesBilled,
  type LateFeeRate,
} from "./late-fee-rates";

/**
 * The invoices of a reservation's late fee payments, as the writers of its fees
 * and of its invoices read them, under the reservation's lock, which each of
 * them takes. What they come to by tax rate is `late-fee-rates.ts`.
 */

type Reader = Pick<Database | Transaction, "select">;

const hundredths = (amount: string | null) => Math.round(Number(amount ?? 0) * 100);

/** The late fee payments of a reservation that have an invoice, oldest first, and what was credited on each. */
export async function readInvoicedLateFees(executor: Reader, reservationId: string) {
  const rows = await executor
    .select({
      paymentId: payments.id,
      status: payments.status,
      amount: payments.amount,
      invoiceId: invoices.id,
      lines: invoices.lines,
      total: invoices.totalInclTax,
    })
    .from(invoicePayments)
    .innerJoin(payments, eq(payments.id, invoicePayments.paymentId))
    .innerJoin(invoices, eq(invoices.id, invoicePayments.invoiceId))
    .where(
      and(
        eq(payments.reservationId, reservationId),
        eq(payments.type, "late_fee"),
        eq(invoices.type, "invoice"),
      ),
    )
    .orderBy(asc(payments.createdAt), asc(payments.id));
  if (rows.length === 0) return [];
  const notes = await executor
    .select({
      precedingInvoiceId: invoices.precedingInvoiceId,
      lines: invoices.lines,
      total: invoices.totalInclTax,
    })
    .from(invoices)
    .where(
      and(
        eq(invoices.type, "credit_note"),
        inArray(
          invoices.precedingInvoiceId,
          rows.map((row) => row.invoiceId),
        ),
      ),
    );
  return rows.map((row) => {
    const own = notes.filter((note) => note.precedingInvoiceId === row.invoiceId);
    return {
      ...row,
      invoiced: hundredths(row.total),
      creditedLines: own.flatMap((note) => note.lines),
      credited: own.reduce((sum, note) => sum + hundredths(note.total), 0),
    };
  });
}

/** Each of those invoices with its credit notes, and what was given back since without one. */
async function readInvoices(executor: Reader, reservationId: string): Promise<InvoicedLateFee[]> {
  const invoiced = await readInvoicedLateFees(executor, reservationId);
  if (invoiced.length === 0) return [];
  const refunds = await executor
    .select({
      amount: payments.amount,
      status: payments.status,
      refundOfPaymentId: payments.refundOfPaymentId,
      stripeRefundId: payments.stripeRefundId,
      stripePaymentIntentId: payments.stripePaymentIntentId,
      stripeCheckoutSessionId: payments.stripeCheckoutSessionId,
    })
    .from(payments)
    .where(
      and(
        eq(payments.reservationId, reservationId),
        inArray(
          payments.refundOfPaymentId,
          invoiced.map((row) => row.paymentId),
        ),
      ),
    );
  return invoiced.map((row) => {
    // A Stripe refund already came off the payment's amount; one given by hand did not.
    const byHand = refunds
      .filter(
        (refund) =>
          refund.refundOfPaymentId === row.paymentId &&
          refund.status === "completed" &&
          !isStripeRefundRow(refund),
      )
      .reduce((sum, refund) => sum + hundredths(refund.amount), 0);
    const kept = row.status === "completed" ? hundredths(row.amount) - byHand : 0;
    return {
      lines: row.lines,
      credited: row.creditedLines,
      toCredit: Math.max(0, row.invoiced - row.credited - kept),
    };
  });
}

/** What the invoices of the reservation's late fees bill at each tax rate, in hundredths (`lateFeesBilled`). */
export const readLateFeesBilled = async (executor: Reader, reservationId: string) =>
  lateFeesBilled(await readInvoices(executor, reservationId));

/**
 * The tax rates a late fee payment of the reservation is invoiced at, by what
 * each still has to invoice (`lateFeeRatesToInvoice`).
 */
export async function readLateFeeRatesToInvoice(
  executor: Reader,
  reservationId: string,
): Promise<LateFeeRate[]> {
  const owed = await executor
    .select({ taxRate: reservationLateFees.taxRate, amount: reservationLateFees.amount })
    .from(reservationLateFees)
    .where(
      and(
        eq(reservationLateFees.reservationId, reservationId),
        isNull(reservationLateFees.cancelledAt),
      ),
    );
  return lateFeeRatesToInvoice(owed, await readInvoices(executor, reservationId));
}
