import {
  cancelStripeMigrationInput,
  cancelStripeMigrationOutput,
  dismissStripeMigrationBannerInput,
  openLegacyStripeDashboardInput,
  openStripeMigrationInput,
  openStripeOnboardingInput,
  stripeAccountActionInput,
  stripeAccountActionOutput,
  stripePageOutput,
} from "../../contracts/stripe-account";
import { isNativeAppRequest } from "../../platform/native-app-policy";
import type { ProcedureScope } from "../../platform/permissions";
import {
  cancelStripeMigration,
  disconnectStripeAccount,
  dismissStripeMigrationOffer,
  openLegacyStripeDashboard,
  openStripeDashboard,
  openStripeMigration,
  openStripeOnboarding,
  type StripeAccountCaller,
} from "../../services/stripe-account";
import type { ProductContext } from "./product-context";
import { requirePort, sessionStoreProcedure } from "./session-procedures";
import { settingsActor } from "./settings-context";

/**
 * The dashboard's own Stripe Connect flows: they send the browser to Stripe directly. An
 * agent gets the first two steps as handoff links (./payments.ts), on the same service.
 * Never on a demo store (platform/demo-store-policy.ts).
 */

/** Only members who manage the settings touch the store's Stripe account. */
const SCOPE: ProcedureScope = { domain: "settings", level: "write", role: "manage_settings" };

const callerOf = (context: ProductContext): StripeAccountCaller => ({
  store: context.store,
  viewer: {
    userId: context.actor.credential.userId,
    platformAdmin: context.actor.isPlatformAdmin,
  },
  eventStore: settingsActor(context).store,
  nativeApp: isNativeAppRequest(context.headers),
  ports: context.ports,
  returns: requirePort(context.ports.stripeAccount),
});

const openOnboarding = sessionStoreProcedure("payments.startStripeOnboarding", SCOPE)
  .meta({ secretOutput: true })
  .input(openStripeOnboardingInput)
  .output(stripePageOutput)
  .handler(({ context, input }) => openStripeOnboarding(callerOf(context), input.next));

const openDashboard = sessionStoreProcedure("payments.getStripeDashboardUrl", SCOPE)
  .meta({ secretOutput: true })
  .input(stripeAccountActionInput)
  .output(stripePageOutput)
  .handler(({ context }) => openStripeDashboard(callerOf(context)));

const disconnect = sessionStoreProcedure("payments.disconnectStripe", SCOPE)
  .input(stripeAccountActionInput)
  .output(stripeAccountActionOutput)
  .handler(async ({ context }) => {
    await disconnectStripeAccount(callerOf(context));
    return { success: true as const };
  });

const openMigration = sessionStoreProcedure("payments.startStripeAccountMigration", SCOPE)
  .meta({ secretOutput: true })
  .input(openStripeMigrationInput)
  .output(stripePageOutput)
  .handler(({ context, input }) => openStripeMigration(callerOf(context), input));

const cancelMigration = sessionStoreProcedure("payments.cancelStripeAccountMigration", SCOPE)
  .input(cancelStripeMigrationInput)
  .output(cancelStripeMigrationOutput)
  .handler(({ context, input }) => cancelStripeMigration(callerOf(context), input.accountId));

const dismissMigrationBanner = sessionStoreProcedure("payments.dismissStripeMigrationBanner", SCOPE)
  .input(dismissStripeMigrationBannerInput)
  .output(stripeAccountActionOutput)
  .handler(async ({ context, input }) => {
    await dismissStripeMigrationOffer(callerOf(context), input.storeId);
    return { success: true as const };
  });

const openLegacyDashboard = sessionStoreProcedure("payments.getLegacyStripeDashboardUrl", SCOPE)
  .meta({ secretOutput: true })
  .input(openLegacyStripeDashboardInput)
  .output(stripePageOutput)
  .handler(({ context, input }) => openLegacyStripeDashboard(callerOf(context), input.accountId));

export const dashboardStripeAccountRouter = {
  openOnboarding,
  openDashboard,
  disconnect,
  openMigration,
  cancelMigration,
  dismissMigrationBanner,
  openLegacyDashboard,
};
