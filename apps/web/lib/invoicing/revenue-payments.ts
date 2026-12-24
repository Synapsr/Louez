import { and, asc, eq } from "drizzle-orm";

import { readInvoicedLateFees } from "@louez/api/services/late-fee-invoices";
import { type Database, invoicePayments, invoices, payments, type Transaction } from "@louez/db";

import { fromStripeCents } from "@/lib/stripe";

import { amountToInvoice, type RefundCredit, refundCredits } from "./util.revenue-payments";

type Reader = Pick<Database | Transaction, "select">;

const hundredths = (amount: string | null) => Math.round(Number(amount ?? 0) * 100);

/** The payments of a reservation still to invoice, oldest first, each with what its invoice bills. */
export async function readPaymentsToInvoice(
  executor: Reader,
  reservationId: string,
): Promise<Array<{ id: string; amount: string }>> {
  const [rows, billed] = await Promise.all([
    executor
      .select({
        id: payments.id,
        type: payments.type,
        status: payments.status,
        amount: payments.amount,
        stripeRefundId: payments.stripeRefundId,
        refundOfPaymentId: payments.refundOfPaymentId,
        retainedFromPaymentId: payments.retainedFromPaymentId,
      })
      .from(payments)
      .where(eq(payments.reservationId, reservationId))
      .orderBy(asc(payments.paidAt), asc(payments.createdAt)),
    executor
      .select({ paymentId: invoicePayments.paymentId, totalInclTax: invoices.totalInclTax })
      .from(invoicePayments)
      .innerJoin(payments, eq(payments.id, invoicePayments.paymentId))
      .leftJoin(invoices, eq(invoices.id, invoicePayments.invoiceId))
      .where(eq(payments.reservationId, reservationId)),
  ]);
  const invoiced = new Map(
    billed.map((row) => [row.paymentId, Math.round(Number(row.totalInclTax ?? 0) * 100)]),
  );
  return rows.flatMap((row) => {
    const amount = amountToInvoice(row, rows, invoiced);
    return amount > 0 ? [{ id: row.id, amount: (amount / 100).toFixed(2) }] : [];
  });
}

/**
 * What a completed Stripe refund of a payment credits, invoice by invoice, when
 * late fees are kept from that payment (`refundCredits`); null when none is,
 * and the refund is credited whole on the payment's own invoice.
 */
export async function readRefundCredits(
  executor: Reader,
  input: { reservationId: string; paymentId: string; refundAmount: string; currency: string },
): Promise<RefundCredit[] | null> {
  const { reservationId, paymentId, currency } = input;
  const inHundredths = (minor: number | null) =>
    minor === null ? null : Math.round(fromStripeCents(minor, currency) * 100);
  const rows = await executor
    .select({
      id: payments.id,
      type: payments.type,
      status: payments.status,
      amount: payments.amount,
      grossMinor: payments.grossMinor,
      refundOfPaymentId: payments.refundOfPaymentId,
      retainedFromPaymentId: payments.retainedFromPaymentId,
    })
    .from(payments)
    .where(eq(payments.reservationId, reservationId))
    .orderBy(asc(payments.createdAt), asc(payments.id));
  const fees = rows.filter(
    (row) =>
      row.type === "late_fee" &&
      row.retainedFromPaymentId === paymentId &&
      (row.status === "completed" || row.status === "refunded"),
  );
  const payment = rows.find((row) => row.id === paymentId);
  if (!payment || fees.length === 0) return null;

  const invoicedFees = await readInvoicedLateFees(executor, reservationId);
  const [invoice] = await executor
    .select({ id: invoices.id, total: invoices.totalInclTax })
    .from(invoicePayments)
    .innerJoin(invoices, eq(invoices.id, invoicePayments.invoiceId))
    .where(and(eq(invoicePayments.paymentId, paymentId), eq(invoices.type, "invoice")))
    .limit(1);
  const notes = invoice
    ? await executor
        .select({ total: invoices.totalInclTax })
        .from(invoices)
        .where(and(eq(invoices.type, "credit_note"), eq(invoices.precedingInvoiceId, invoice.id)))
    : [];
  const refunded = rows
    .filter((row) => row.refundOfPaymentId === paymentId && row.status === "completed")
    .reduce((sum, row) => sum + hundredths(row.amount), 0);
  return refundCredits({
    refund: hundredths(input.refundAmount),
    refunded,
    payment: {
      paymentId,
      gross: inHundredths(payment.grossMinor) ?? hundredths(payment.amount) + refunded,
      invoiced: hundredths(invoice?.total ?? null),
      credited: notes.reduce((sum, note) => sum + hundredths(note.total), 0),
    },
    lateFees: fees.map((fee) => {
      const own = invoicedFees.find((row) => row.paymentId === fee.id);
      return {
        paymentId: fee.id,
        gross: inHundredths(fee.grossMinor) ?? hundredths(fee.amount),
        invoiced: own?.invoiced ?? 0,
        credited: own?.credited ?? 0,
      };
    }),
  });
}
