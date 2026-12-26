import { sql } from "drizzle-orm";

import type { SQL, SQLWrapper } from "drizzle-orm";
import { payments } from "./schema";

/** The three ids of a `payments` row, or of an alias of it in a self-join. */
interface StripeRefundColumns {
  stripeRefundId: SQLWrapper;
  stripePaymentIntentId: SQLWrapper;
  checkoutSessionId: SQLWrapper;
}

/**
 * A Stripe refund is stored as its own positive row: it carries the refund id
 * and none of the ids a charge is created with. The refund id alone does not
 * identify it, because older webhooks also stamped it on the refunded charge
 * row, which keeps its payment intent or checkout session.
 *
 * The refunded charge row is already brought down to its net amount, so a
 * Stripe refund row is neither money received nor money to subtract again.
 */
export function isStripeRefundPaymentSql(row: StripeRefundColumns = payments): SQL<boolean> {
  return sql<boolean>`(
    ${row.stripeRefundId} IS NOT NULL
    AND ${row.stripePaymentIntentId} IS NULL
    AND ${row.checkoutSessionId} IS NULL
  )`;
}

/**
 * A refund row that counts the money it gives back (`refundRowCounts` in
 * @louez/utils): completed, a Stripe refund Stripe still states pending, which it
 * already counts on its charge, or one asked of the store's own processor.
 */
export function refundRowCountsSql(): SQL<boolean> {
  return sql<boolean>`(
    ${payments.status} = 'completed'
    OR (${payments.status} = 'pending' AND (
      ${isStripeRefundPaymentSql()}
      OR (${payments.refundOfPaymentId} IS NOT NULL AND ${payments.method} = 'online')
    ))
  )`;
}

/**
 * Money received: never a row that gives money back, whether a manual refund
 * (it points at the row it refunds) or a Stripe refund.
 */
export function isPaymentReceiptSql(): SQL<boolean> {
  return sql<boolean>`(
    ${payments.refundOfPaymentId} IS NULL
    AND NOT ${isStripeRefundPaymentSql()}
  )`;
}

/**
 * A payment taken, held or given back through Stripe: its method says so, or it names
 * a Stripe object. A payment recorded by hand (cash, check, transfer) is not one.
 */
export function isStripePaymentSql(): SQL<boolean> {
  return sql<boolean>`(
    ${payments.method} = 'stripe'
    OR ${payments.stripePaymentIntentId} IS NOT NULL
    OR ${payments.checkoutSessionId} IS NOT NULL
    OR ${payments.stripeChargeId} IS NOT NULL
    OR ${payments.stripeRefundId} IS NOT NULL
  )`;
}
