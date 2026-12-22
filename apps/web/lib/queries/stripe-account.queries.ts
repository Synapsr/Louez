import { orpc } from "@/lib/orpc/react";

/** The store's Stripe account: its onboarding, its dashboard, and its move to one of its own. */
export const stripeAccountMutations = {
  openOnboarding: () => orpc.dashboard.stripeAccount.openOnboarding.mutationOptions(),
  openDashboard: () => orpc.dashboard.stripeAccount.openDashboard.mutationOptions(),
  disconnect: () => orpc.dashboard.stripeAccount.disconnect.mutationOptions(),
  openMigration: () => orpc.dashboard.stripeAccount.openMigration.mutationOptions(),
  cancelMigration: () => orpc.dashboard.stripeAccount.cancelMigration.mutationOptions(),
  dismissMigrationBanner: () =>
    orpc.dashboard.stripeAccount.dismissMigrationBanner.mutationOptions(),
  openLegacyDashboard: () => orpc.dashboard.stripeAccount.openLegacyDashboard.mutationOptions(),
};
