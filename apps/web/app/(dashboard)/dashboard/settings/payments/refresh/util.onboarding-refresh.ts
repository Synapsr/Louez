import type { ConnectAccountAccess } from "@louez/api/services/stripe-connect";

/**
 * The refresh of the store's onboarding link that expired: `link`, Stripe's new link for
 * its account; `none`, nothing to give (an account other stores share that the member
 * does not all manage: its onboarding is theirs too); `failed`, Stripe made no link.
 */
export type StripeOnboardingRefresh =
  | { readonly kind: "link"; readonly url: string }
  | { readonly kind: "none" }
  | { readonly kind: "failed" };

/**
 * A new onboarding link for the store's account, only for a member who may act on the
 * whole account (packages/api `getConnectAccountAccess`).
 */
export async function resolveStripeOnboardingRefresh(
  accountId: string,
  deps: {
    readonly readAccess: (accountId: string) => Promise<ConnectAccountAccess>;
    /** Throws when Stripe made no link. */
    readonly createLink: (accountId: string) => Promise<string>;
  },
): Promise<StripeOnboardingRefresh> {
  if ((await deps.readAccess(accountId)) !== "full") return { kind: "none" };
  try {
    return { kind: "link", url: await deps.createLink(accountId) };
  } catch {
    return { kind: "failed" };
  }
}
