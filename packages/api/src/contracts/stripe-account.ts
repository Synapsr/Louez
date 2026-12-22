import { z } from "zod";

import { apiError } from "../platform/errors";

/**
 * The store's Stripe account, as the dashboard's payment settings, home and onboarding
 * change it: they send the browser to Stripe directly, where an agent gets a handoff link
 * (contracts/stripe-connect.ts).
 */

/** Where the dashboard offers a store its own Stripe account. */
export const STRIPE_ACCOUNT_MIGRATION_SURFACES = [
  "dashboard_banner",
  "settings",
  "refund_block",
] as const;
export type StripeAccountMigrationSurface = (typeof STRIPE_ACCOUNT_MIGRATION_SURFACES)[number];

export const stripePageOutput = z.object({ url: z.string() });
export const stripeAccountActionInput = z.object({});
export const stripeAccountActionOutput = z.object({ success: z.literal(true) });

export const openStripeOnboardingInput = z.object({
  /** The page to go to after Stripe, of a short list; any other value goes to the settings. */
  next: z.string().optional(),
});

/** The store the page showed: another one may be open in the dashboard since. */
const storeId = z.string();

export const openStripeMigrationInput = z.object({
  storeId,
  /** Where the member was offered the move, for analytics; an unknown value counts as the settings. */
  surface: z.enum(STRIPE_ACCOUNT_MIGRATION_SURFACES).catch("settings"),
});
/** The onboarding the page showed; an account the store is not onboarding answers `gone`. */
export const cancelStripeMigrationInput = z.object({ accountId: z.string() });
export const cancelStripeMigrationOutput = z.object({
  outcome: z.enum(["canceled", "switched", "gone"]),
});
export const dismissStripeMigrationBannerInput = z.object({ storeId });
export const openLegacyStripeDashboardInput = z.object({ accountId: z.string() });

export const stripeAccountErrors = {
  /** The dashboard has another store open than the one the page shows. */
  activeStoreChanged: () =>
    apiError("CONFLICT", "ACTIVE_STORE_CHANGED", {
      message: "Another store was opened since the page was loaded. Reload it to go on.",
      i18nKey: "errors.activeStoreChanged",
    }),
};
