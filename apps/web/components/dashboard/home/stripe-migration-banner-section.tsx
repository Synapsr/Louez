import type { MemberRole } from "@louez/utils";

import { getStripeAccountMigrationOffer } from "@/lib/stripe/account-migration";
import { isStripeMigrationBannerDismissed } from "@/lib/stripe/account-migration-core";

import { StripeMigrationBanner } from "./stripe-migration-banner";

interface StripeMigrationBannerSectionProps {
  store: {
    id: string;
    stripeAccountId: string | null;
    role: MemberRole;
    stripeMigrationBannerDismissedAt: Date | null;
  };
}

/**
 * The home's offer of a Stripe account of the store's own (lib/stripe/account-migration.ts),
 * unless it was closed less than 30 days ago. Rendered inside a Suspense boundary: reading
 * the store's account from Stripe never holds the home back, and a Stripe that cannot be
 * read shows nothing.
 */
export const StripeMigrationBannerSection = async ({
  store,
}: StripeMigrationBannerSectionProps) => {
  if (isStripeMigrationBannerDismissed(store.stripeMigrationBannerDismissedAt, new Date())) {
    return null;
  }
  const offer = await getStripeAccountMigrationOffer(store);
  return offer && <StripeMigrationBanner onboarding={offer.onboardingAccountId !== null} />;
};
