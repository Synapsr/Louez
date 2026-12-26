import { ORPCError } from "@orpc/server";

/**
 * What a demo store (packages/db demo-stores.ts) refuses: every action that
 * reaches outside the visitor's sandbox or costs money. Everything else of the
 * dashboard works, on the sandbox's invented data.
 *
 * Procedures are named by their router path, as the dashboard router mounts
 * them (`team.invite`), matched on the end of the full path so the same entry
 * covers every transport. A procedure added to one of these domains later is
 * refused only once it is listed here: the domains below are the ones to check.
 * Reads that only answer from the store's own row (payouts, Stripe status,
 * insurer state) stay: a demo store has no Stripe account or insurer to call.
 */
export const DEMO_REFUSED_PROCEDURES: readonly string[] = [
  // Team: invitations are e-mails to real addresses; members are real accounts.
  "team.invite",
  "team.cancelInvitation",
  "team.removeMember",
  "team.resendInvitation",
  "team.invitationLink",
  // Billing: a card, a plan, an offer.
  "billing.startCardSetup",
  "billing.openCardSetup",
  "billing.startPlanOffer",
  "subscriptions.createCheckout",
  "subscriptions.previewPlanChange",
  "subscriptions.changePlan",
  "subscriptions.keepCurrentPlan",
  "subscriptions.openCustomerPortal",
  "subscriptions.openBillingPortal",
  "subscriptions.cancel",
  "subscriptions.switchToPayAsYouGo",
  "subscriptions.reactivate",
  // Stores: another store under the demo account, a launch.
  "stores.create",
  "stores.updateOnboardingInfo",
  "stores.completeOnboarding",
  // Payments through Stripe: onboarding, payouts, refunds of an online payment.
  "payments.startStripeOnboarding",
  "payments.openStripeDashboard",
  "stripeAccount.openOnboarding",
  "stripeAccount.openDashboard",
  "stripeAccount.disconnect",
  "stripeAccount.openMigration",
  "stripeAccount.cancelMigration",
  "stripeAccount.dismissMigrationBanner",
  "stripeAccount.openLegacyDashboard",
  "paymentProcessors.connect",
  "paymentProcessors.choose",
  "paymentProcessors.disconnect",
  "payments.refund",
  // Integrations: an insurer, a calendar, a provider account.
  "integrations.setEnabled",
  "integrations.updateGoogleCalendarSettings",
  "integrations.resyncGoogleCalendar",
  "integrations.disconnectGoogleCalendar",
  "integrations.connectTulip",
  "integrations.disconnectTulip",
  "integrations.updateTulipConfiguration",
  "integrations.upsertTulipProductMapping",
  "integrations.pushTulipProductUpdate",
  "integrations.createTulipProduct",
  "integrations.request",
  // SMS credits: a Stripe payment.
  "sms.createTopupCheckout",
  // The storefront's address is global: a visitor does not take one.
  "onlineStore.updateSlug",
  // A company registry lookup calls a provider.
  "settings.searchCompanyRegistry",
  // The store's own Discord channel and phone, Google's listings, the marketplace.
  "notifications.updateDiscordWebhook",
  "notifications.testDiscordWebhook",
  "notifications.updateOwnerPhone",
  "reviewBooster.updateSettings",
  "reviewBooster.searchPlaces",
  "reviewBooster.getPlaceDetails",
  "marketplace.enable",
  "marketplace.confirmClaim",
  // Agents and API keys: no programmatic access to a sandbox.
  "apiKeys.create",
  "apiKeys.updateConfirmation",
  // Paid image models.
  "products.enhanceImage",
  "products.removeImageBackground",
  // AI: Stripe, and the telephony provider's numbers (turning the agent off releases one).
  "ai.createCreditTopupCheckout",
  "ai.updateCreditsAutoTopup",
  "ai.updatePhoneSettings",
  "ai.searchVoiceNumbers",
  "ai.provisionVoiceNumber",
  "ai.linkVoiceNumber",
  "ai.releaseVoiceNumber",
  "agentConnections.authorize",
  "agentConnections.update",
];

/**
 * The same refusals by capability (`meta.capability` of a store procedure),
 * which names a procedure whatever its router path, for the API and the MCP.
 */
export const DEMO_REFUSED_CAPABILITIES: readonly string[] = [
  "team.inviteMember",
  "team.cancelInvitation",
  "team.getInvitationLink",
  "team.removeMember",
  "team.resendInvitation",
  "billing.startCardSetup",
  "billing.startPlanOffer",
  "billing.createCheckout",
  "billing.previewPlanChange",
  "billing.changePlan",
  "billing.keepCurrentPlan",
  "billing.openCustomerPortal",
  "billing.openBillingPortal",
  "billing.cancelSubscription",
  "billing.switchToPayAsYouGo",
  "billing.reactivateSubscription",
  "stores.create",
  "stores.updateOnboardingInfo",
  "stores.completeOnboarding",
  "payments.startStripeOnboarding",
  "payments.getStripeDashboardUrl",
  "payments.disconnectStripe",
  "payments.connectProcessor",
  "payments.chooseProcessor",
  "payments.disconnectProcessor",
  "payments.startStripeAccountMigration",
  "payments.cancelStripeAccountMigration",
  "payments.dismissStripeMigrationBanner",
  "payments.getLegacyStripeDashboardUrl",
  "reservations.refundStripePayment",
  "online_store.updateSlug",
  "settings.searchCompanyRegistry",
  "integrations.request",
  "sms.createTopupCheckout",
  "settings.updateDiscordWebhook",
  "settings.testDiscordWebhook",
  "settings.updateOwnerPhone",
  "settings.updateReviewBooster",
  "settings.searchGooglePlaces",
  "settings.getGooglePlaceDetails",
  "online_store.enableMarketplaceChannel",
  "online_store.confirmDirectoryClaim",
  // Paid image models.
  "products.enhanceImage",
  "products.removeImageBackground",
  "ai.createCreditTopupCheckout",
  "ai.updateCreditsAutoTopup",
  "ai.updatePhoneSettings",
  "ai.searchVoiceNumbers",
  "ai.provisionVoiceNumber",
  "ai.linkVoiceNumber",
  "ai.releaseVoiceNumber",
];

const REFUSED = new Set(DEMO_REFUSED_PROCEDURES);
const REFUSED_CAPABILITIES = new Set(DEMO_REFUSED_CAPABILITIES);

/** Whether a procedure, by its router path or its capability, is refused on a demo store. */
export function isRefusedOnDemoStore(path: readonly string[], capability?: string): boolean {
  if (capability && REFUSED_CAPABILITIES.has(capability)) return true;
  for (let start = 0; start < path.length - 1; start++) {
    if (REFUSED.has(path.slice(start).join("."))) return true;
  }
  return false;
}

/** The refusal a demo store answers, translated by the dashboard (`errors.demoStoreActionDisabled`). */
export function demoStoreRefusal(): ORPCError<"FORBIDDEN", { code: "DEMO_STORE_REFUSED" }> {
  return new ORPCError("FORBIDDEN", {
    message: "errors.demoStoreActionDisabled",
    data: { code: "DEMO_STORE_REFUSED" },
  });
}
