import { eq } from "drizzle-orm";

import { db, stores } from "@louez/db";

import { captureProductServerEvent } from "@/lib/product-analytics/analytics";
import {
  productAnalyticsEvents,
  stripeAccountMigrationAnalyticsBaseProperties,
} from "@/lib/product-analytics/analytics-events";
import { switchFailureReasonCode } from "@/lib/stripe/account-migration-core";

// The server's own events of a store's move to its own Stripe account
// (docs/analytics/stripe-account-migration.md), server-only as analytics.ts is. Its
// completion is a lifecycle event, queued by the switch itself (packages/api
// services/stripe-connect.ts).

/**
 * One of the move's events counted on the server, best effort: who did it, the store,
 * and the event's own codes. Never throws.
 */
export function captureStripeAccountMigrationEvent(input: {
  readonly distinctId: string | null | undefined;
  readonly storeId: string;
  readonly event:
    | typeof productAnalyticsEvents.stripeAccountMigrationStarted
    | typeof productAnalyticsEvents.stripeAccountMigrationResumed
    | typeof productAnalyticsEvents.stripeAccountMigrationCanceled
    | typeof productAnalyticsEvents.stripeAccountMigrationPromptDismissed
    | typeof productAnalyticsEvents.stripeAccountMigrationSwitchFailed;
  readonly properties?: Record<string, string>;
}): Promise<void> {
  return captureProductServerEvent({
    distinctId: input.distinctId,
    event: input.event,
    properties: {
      ...stripeAccountMigrationAnalyticsBaseProperties,
      ...input.properties,
      store_id: input.storeId,
    },
  });
}

/**
 * A switch to the store's own account that failed unexpectedly, on the return from
 * Stripe's onboarding or the `account.updated` webhook: counted on the store's owner,
 * with the failure's code only. Nothing was written; the active account still takes
 * payments. Never throws.
 */
export async function captureStripeAccountMigrationSwitchFailed(input: {
  readonly storeId: string;
  readonly error: unknown;
}): Promise<void> {
  try {
    const owner = await db.query.stores.findFirst({
      where: eq(stores.id, input.storeId),
      columns: { userId: true },
    });
    await captureStripeAccountMigrationEvent({
      distinctId: owner?.userId,
      storeId: input.storeId,
      event: productAnalyticsEvents.stripeAccountMigrationSwitchFailed,
      properties: { surface: "server", reason_code: switchFailureReasonCode(input.error) },
    });
  } catch {
    // Analytics never stands in the way of the switch's own handling.
  }
}
