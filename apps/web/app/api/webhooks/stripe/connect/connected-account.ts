import { after } from "next/server";

import { type BillingAlerts, createBillingAlerts } from "@/lib/billing-sync/alerts";
import { log } from "@/lib/evlog";
import { connectedAccountOwner } from "@/lib/stripe/connected-accounts";
import { isAccountAccessRefused } from "@/lib/stripe/request-failure";

// Whether Louez acts on a Connect event's account, decided from Louez's own
// rows alone, before any handler: an account no store holds, none of a store's
// accounts names (onboarding, left or given up) and no payment recorded is not
// acted on, the route answers 2xx and Stripe is never asked.
// Nothing Stripe answers about an account makes the route acknowledge an
// event: once a handler runs, every failure answers 5xx, so Stripe sends the
// event again for as long as it retries, and an account connected again
// meanwhile resumes it. When the failure is Stripe saying the platform has no
// access to a known account, the platform is alerted
// (`alertIfAccountUnreachable`): Stripe retries such an event, then drops it,
// and the alert is what tells the platform.

export type ConnectedAccountVerdict =
  | { readonly act: true; readonly owner: { readonly storeId: string } | null }
  | { readonly act: false };

/**
 * Whether the route runs the event's handler, from Louez's rows alone. An
 * event without an account goes to its handler, which says so itself.
 */
export async function connectedAccountVerdict(
  event: {
    readonly id: string;
    readonly type: string;
    readonly accountId: string | undefined;
  },
  owner: typeof connectedAccountOwner = connectedAccountOwner,
): Promise<ConnectedAccountVerdict> {
  const { id, type, accountId } = event;
  if (!accountId) return { act: true, owner: null };
  const known = await owner(accountId);
  if (!known) {
    log.warn({
      stripeWebhook: { event: type, issue: "account_unknown", stripeEventId: id, accountId },
    });
    return { act: false };
  }
  return { act: true, owner: known };
}

/**
 * After a handler failed, which the route answers 5xx: when Stripe said the
 * platform has no access to the event's known account, the platform is
 * alerted (an Evlog error each time, the admin Discord channel once an hour).
 * Never throws: the answer stays 5xx.
 */
export async function alertIfAccountUnreachable(
  event: {
    readonly id: string;
    readonly type: string;
    readonly accountId: string | undefined;
    readonly owner: { readonly storeId: string } | null;
  },
  error: unknown,
  alerts: () => BillingAlerts = () => createBillingAlerts({ schedule: after }),
): Promise<void> {
  const { id, type, accountId, owner } = event;
  if (!accountId || !owner || !isAccountAccessRefused(error)) return;
  try {
    await alerts().alert(
      "connected_account_unreachable",
      `Stripe answers that the platform has no access to the connected account ${accountId} of store ${owner.storeId}: its ${type} event ${id} failed. Stripe sends it again while it retries, then drops it; connect the account again to have it recorded.`,
    );
  } catch {
    // An alert that cannot be raised never changes the answer.
  }
}
