import { dashboardPath } from "@louez/api/platform/links";

import { env } from "@/env";

/**
 * Paths the Stripe Connect flow may bounce back to after the hosted KYC,
 * instead of the default settings callback screen. Exact-match allowlist:
 * `next` round-trips through Stripe as a query param, so anything looser
 * would be an open redirect.
 */
const ALLOWED_NEXT_PATHS = ["/onboarding/source"];

export function sanitizeStripeNextPath(value: unknown): string | null {
  return typeof value === "string" && ALLOWED_NEXT_PATHS.includes(value) ? value : null;
}

export function stripeReturnUrls(next: string | null): {
  returnUrl: string;
  refreshUrl: string;
} {
  const suffix = next ? `?next=${encodeURIComponent(next)}` : "";
  return {
    returnUrl: `${env.NEXT_PUBLIC_APP_URL}/dashboard/settings/payments/callback${suffix}`,
    refreshUrl: `${env.NEXT_PUBLIC_APP_URL}/dashboard/settings/payments/refresh${suffix}`,
  };
}

/** The `mode` of a return from the onboarding of the store's own account, replacing its active one. */
export const STRIPE_MIGRATION_MODE = "migrate";

/** The parameter naming the account the onboarding is for. */
export const STRIPE_MIGRATION_ACCOUNT_PARAM = "account";

/** A Stripe account id, as Stripe makes them. */
const STRIPE_ACCOUNT_ID = /^acct_[A-Za-z0-9]{1,64}$/;

/** An onboarding of a store's own Stripe account: the store, and the account it opened. */
export interface StripeMigrationAttemptRef {
  readonly storeId: string;
  readonly accountId: string;
}

/**
 * The dashboard paths Stripe sends the member back to from the onboarding of the store's
 * own Standard account, which replaces its active one without a pause: the settings
 * callback and refresh pages, in migration mode, naming the account onboarded. The path
 * names the store too (`dashboardPath`): the dashboard opens that store, asking first when
 * another one is open, so a return is never read on another store.
 */
export function stripeMigrationPaths(attempt: StripeMigrationAttemptRef): {
  returnPath: string;
  refreshPath: string;
} {
  const query = new URLSearchParams({
    mode: STRIPE_MIGRATION_MODE,
    [STRIPE_MIGRATION_ACCOUNT_PARAM]: attempt.accountId,
  }).toString();
  const store = { id: attempt.storeId };
  return {
    returnPath: dashboardPath(store, `/dashboard/settings/payments/callback?${query}`),
    refreshPath: dashboardPath(store, `/dashboard/settings/payments/refresh?${query}`),
  };
}

/** `stripeMigrationPaths`, as the URLs Stripe is given. */
export function stripeMigrationReturnUrls(attempt: StripeMigrationAttemptRef): {
  returnUrl: string;
  refreshUrl: string;
} {
  const { returnPath, refreshPath } = stripeMigrationPaths(attempt);
  return {
    returnUrl: `${env.NEXT_PUBLIC_APP_URL}${returnPath}`,
    refreshUrl: `${env.NEXT_PUBLIC_APP_URL}${refreshPath}`,
  };
}

/**
 * The account a return or a refresh in migration mode names, or null: not in migration
 * mode, or no account id as Stripe makes them.
 */
export function readStripeMigrationAccount(params: {
  readonly mode?: unknown;
  readonly [STRIPE_MIGRATION_ACCOUNT_PARAM]?: unknown;
}): string | null {
  const accountId = params[STRIPE_MIGRATION_ACCOUNT_PARAM];
  return params.mode === STRIPE_MIGRATION_MODE &&
    typeof accountId === "string" &&
    STRIPE_ACCOUNT_ID.test(accountId)
    ? accountId
    : null;
}
