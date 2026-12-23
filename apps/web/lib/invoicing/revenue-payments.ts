import { asc, eq } from "drizzle-orm";

import { type Database, invoicePayments, invoices, payments, type Transaction } from "@louez/db";

import { amountToInvoice } from "./util.revenue-payments";

/** The payments of a reservation still to invoice, oldest first, each with what its invoice bills. */
export async function readPaymentsToInvoice(
  executor: Pick<Database | Transaction, "select">,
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
