import { type SQL, and, eq, exists, inArray, or, sql } from "drizzle-orm";

import { findConnectAccounts } from "@louez/api/services/stripe-connect";
import { db, payments, reservations, storeStripeAccounts, stores } from "@louez/db";

// Which stores a Stripe Connect account belongs to. A store may have had several: the
// one it holds (`stores.stripe_account_id`), one it is onboarding to replace it, and
// those it left, which `store_stripe_accounts` keeps (packages/api
// services/stripe-connect.ts); stores of one merchant may share one. A payment row
// names the account it was taken on.

/** The accounts a store took or takes payments on: its active one, and those it left. */
const PAYMENT_ACCOUNT_STATUSES = ["active", "legacy_refund_only"] as const;

/**
 * A store a known account belongs to: one holding it, one whose accounts name it
 * (onboarding, left or given up), else a recorded payment's. Null for an account
 * Louez does not know.
 */
export async function connectedAccountOwner(
  accountId: string,
): Promise<{ readonly storeId: string } | null> {
  const [known] = await findConnectAccounts(accountId);
  if (known) return { storeId: known.storeId };
  // A payment recorded on an account no store row names any more.
  const [payment] = await db
    .select({ storeId: reservations.storeId })
    .from(payments)
    .innerJoin(reservations, eq(reservations.id, payments.reservationId))
    .where(eq(payments.stripeAccountId, accountId))
    .limit(1);
  return payment ?? null;
}

/**
 * Whether the store of the query's `stores` row took or takes payments on the
 * account: it holds it, or its accounts name it as one it left. Needs `stores` in
 * the query.
 */
export const storeAccountSql = (accountId: string): SQL | undefined =>
  or(
    eq(stores.stripeAccountId, accountId),
    exists(
      db
        .select({ one: sql`1` })
        .from(storeStripeAccounts)
        .where(
          and(
            eq(storeStripeAccounts.storeId, stores.id),
            eq(storeStripeAccounts.stripeAccountId, accountId),
            inArray(storeStripeAccounts.status, [...PAYMENT_ACCOUNT_STATUSES]),
          ),
        ),
    ),
  );

/**
 * Whether the store took or takes payments on the account: it holds it, left it, or
 * one of its payments names it. An account it is only onboarding has taken none.
 */
export async function isStoreConnectedAccount(
  storeId: string,
  accountId: string,
): Promise<boolean> {
  const [store] = await db
    .select({ id: stores.id })
    .from(stores)
    .where(and(eq(stores.id, storeId), storeAccountSql(accountId)))
    .limit(1);
  if (store) return true;
  const [payment] = await db
    .select({ id: payments.id })
    .from(payments)
    .innerJoin(reservations, eq(reservations.id, payments.reservationId))
    .where(and(eq(reservations.storeId, storeId), eq(payments.stripeAccountId, accountId)))
    .limit(1);
  return payment !== undefined;
}

/**
 * The store of the reservation, when that store took or takes payments on the account
 * (`isStoreConnectedAccount`), else null: what a payment heard from the account may
 * write on the reservation, whichever of a merchant's stores share the account.
 */
export async function reservationStoreOnAccount(
  reservationId: string,
  accountId: string,
): Promise<string | null> {
  const [reservation] = await db
    .select({ storeId: reservations.storeId })
    .from(reservations)
    .where(eq(reservations.id, reservationId))
    .limit(1);
  if (!reservation) return null;
  return (await isStoreConnectedAccount(reservation.storeId, accountId))
    ? reservation.storeId
    : null;
}
