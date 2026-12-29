import { z } from "zod";

import { dashboardProcedure } from "../../procedures";
import { dashboardAccountRouter } from "./account";
import { dashboardAgentConnectionsRouter } from "./agent-connections";
import { dashboardAiRouter } from "./ai";
import { dashboardAiAdvisorRouter } from "./ai-advisor";
import { dashboardAnalyticsRouter } from "./analytics";
import { dashboardApiKeysRouter } from "./api-keys";
import { dashboardBillingRouter } from "./billing";
import { dashboardCategoriesRouter } from "./categories";
import { dashboardCustomerFieldsRouter } from "./customer-fields";
import { dashboardCustomersRouter } from "./customers";
import { dashboardHandoffsRouter } from "./handoffs";
import { dashboardInboxRouter } from "./inbox";
import { dashboardInspectionsRouter } from "./inspections";
import { dashboardIntegrationsRouter } from "./integrations";
import { dashboardJobsRouter } from "./jobs";
import { dashboardMarketplaceRouter } from "./marketplace";
import { dashboardNotificationsRouter } from "./notifications";
import { dashboardOnboardingRouter } from "./onboarding";
import { dashboardOnlineStoreRouter } from "./online-store";
import { dashboardPaymentsRouter } from "./payments";
import { dashboardPlatformAdminRouter } from "./platform-admin";
import { dashboardProductsRouter } from "./products";
import { dashboardPurchaseInvoicesRouter } from "./purchase-invoices";
import { dashboardPromoCodesRouter } from "./promo-codes";
import { dashboardReferralRouter } from "./referral";
import { dashboardReservationDetailsRouter } from "./reservation-details";
import { dashboardReservationsRouter } from "./reservations";
import { dashboardReviewBoosterRouter } from "./review-booster";
import { dashboardSearchRouter } from "./search";
import { dashboardSettingsRouter } from "./settings";
import { dashboardSmsRouter } from "./sms";
import { dashboardStoresRouter } from "./stores";
import { dashboardPaymentProcessorsRouter } from "./payment-processors";
import { dashboardStripeAccountRouter } from "./stripe-account";
import { dashboardSubscriptionsRouter } from "./subscriptions";
import { dashboardTeamRouter } from "./team";
import { dashboardTestReservationsRouter } from "./test-reservations";
import { dashboardPartnersRouter } from "./partners";
import { dashboardVisibilityRouter } from "./visibility";

/**
 * Example dashboard procedure for testing the setup
 * Remove or replace with real procedures as needed
 */
const ping = dashboardProcedure
  .input(z.object({ message: z.string() }))
  .handler(async ({ input, context }) => {
    return {
      echo: input.message,
      store: context.store.name,
      storeId: context.store.id,
      userId: context.session.user?.id,
      timestamp: new Date().toISOString(),
    };
  });

/**
 * Dashboard router - procedures for authenticated store members
 * Add new sub-routers here as features are implemented
 */
export const dashboardRouter = {
  ping,
  account: dashboardAccountRouter,
  agentConnections: dashboardAgentConnectionsRouter,
  ai: dashboardAiRouter,
  aiAdvisor: dashboardAiAdvisorRouter,
  analytics: dashboardAnalyticsRouter,
  apiKeys: dashboardApiKeysRouter,
  billing: dashboardBillingRouter,
  categories: dashboardCategoriesRouter,
  customers: dashboardCustomersRouter,
  customerFields: dashboardCustomerFieldsRouter,
  handoffs: dashboardHandoffsRouter,
  inbox: dashboardInboxRouter,
  inspections: dashboardInspectionsRouter,
  integrations: dashboardIntegrationsRouter,
  jobs: dashboardJobsRouter,
  marketplace: dashboardMarketplaceRouter,
  platformAdmin: dashboardPlatformAdminRouter,
  promoCodes: dashboardPromoCodesRouter,
  reservations: dashboardReservationsRouter,
  reservationDetails: dashboardReservationDetailsRouter,
  reviewBooster: dashboardReviewBoosterRouter,
  search: dashboardSearchRouter,
  settings: dashboardSettingsRouter,
  sms: dashboardSmsRouter,
  stores: dashboardStoresRouter,
  stripeAccount: dashboardStripeAccountRouter,
  paymentProcessors: dashboardPaymentProcessorsRouter,
  subscriptions: dashboardSubscriptionsRouter,
  team: dashboardTeamRouter,
  testReservations: dashboardTestReservationsRouter,
  visibility: dashboardVisibilityRouter,
  partners: dashboardPartnersRouter,
  onboarding: dashboardOnboardingRouter,
  onlineStore: dashboardOnlineStoreRouter,
  payments: dashboardPaymentsRouter,
  products: dashboardProductsRouter,
  purchaseInvoices: dashboardPurchaseInvoicesRouter,
  notifications: dashboardNotificationsRouter,
  referral: dashboardReferralRouter,
};
