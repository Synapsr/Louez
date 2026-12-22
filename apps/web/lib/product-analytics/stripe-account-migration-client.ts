"use client";

import posthog from "posthog-js";

import type { StripeAccountMigrationSurface } from "@louez/api/contracts/stripe-account";

import {
  productAnalyticsEvents,
  stripeAccountMigrationAnalyticsBaseProperties,
} from "@/lib/product-analytics/analytics-events";

/**
 * The offer of the store's own Stripe account, shown to a member who may take it
 * (docs/analytics/stripe-account-migration.md): where, on which store. No person.
 */
export const captureStripeAccountMigrationPromptViewed = ({
  storeId,
  surface,
}: {
  storeId: string;
  surface: StripeAccountMigrationSurface;
}) => {
  posthog.capture(productAnalyticsEvents.stripeAccountMigrationPromptViewed, {
    ...stripeAccountMigrationAnalyticsBaseProperties,
    store_id: storeId,
    $groups: { store: storeId },
    surface,
  });
};
