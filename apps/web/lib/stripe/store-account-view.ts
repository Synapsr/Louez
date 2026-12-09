import type { StripeDashboardKind } from "@louez/api/adapters/stripe-connect";
import type { ConnectAccountAccess } from "@louez/api/services/stripe-connect";

import type { ConnectedAccountFinances } from "@/lib/stripe/connected-account-finances";

// What the payment settings show of the store's active Stripe account. The reads are
// passed in: the page gives the live ones.

export interface StoreStripeAccountView {
  /**
   * Other stores the member does not manage share the account (packages/api
   * `getConnectAccountAccess`): its balance, payouts and dashboard, the whole account's,
   * are neither read nor shown.
   */
  readonly shared: boolean;
  /** Its balance and payouts; null when not read, or Stripe could not tell them. */
  readonly finances: ConnectedAccountFinances | null;
  /**
   * Whether its Stripe dashboard may be opened from here: not shared, and not an account
   * Stripe gives none (a kind not read counts as one; the link is checked again).
   */
  readonly dashboardOpenable: boolean;
}

export interface StoreStripeAccountViewDeps {
  readonly readAccess: (accountId: string) => Promise<ConnectAccountAccess>;
  /** Null when Stripe could not tell them. */
  readonly readFinances: (accountId: string) => Promise<ConnectedAccountFinances | null>;
  /** Null when Stripe could not tell it. */
  readonly readDashboardKind: (accountId: string) => Promise<StripeDashboardKind | null>;
}

/**
 * The store's active account as its payment settings show it: read from Stripe only when
 * the instance has Stripe Connect and the account takes charges, and only when the member
 * may see it whole.
 */
export async function readStoreStripeAccountView(
  input: {
    readonly accountId: string | null;
    readonly chargesEnabled: boolean;
    readonly connectConfigured: boolean;
  },
  deps: StoreStripeAccountViewDeps,
): Promise<StoreStripeAccountView> {
  const { accountId } = input;
  if (!accountId) return { shared: false, finances: null, dashboardOpenable: false };
  if ((await deps.readAccess(accountId)) !== "full") {
    return { shared: true, finances: null, dashboardOpenable: false };
  }
  if (!input.connectConfigured || !input.chargesEnabled) {
    return { shared: false, finances: null, dashboardOpenable: true };
  }
  const [finances, dashboardKind] = await Promise.all([
    deps.readFinances(accountId),
    deps.readDashboardKind(accountId),
  ]);
  return { shared: false, finances, dashboardOpenable: dashboardKind !== "none" };
}
