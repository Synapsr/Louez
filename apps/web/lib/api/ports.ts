import type { ApiPorts } from "@louez/api";
import { isEmailConfigured } from "@louez/email";

import { accountPort } from "@/lib/api/account-port";
import { runAfterCommit } from "@/lib/api/after-commit";
import { aiPort } from "@/lib/api/ai-port";
import { billingSettingsPort } from "@/lib/api/billing-settings-port";
import { depositHoldsPort } from "@/lib/api/deposit-holds-port";
import { dispatchApiEffects } from "@/lib/api/effects";
import { integrationRequestsPort } from "@/lib/api/integration-requests-port";
import { invoicesPort } from "@/lib/api/invoices-port";
import { dispatchApiJobs } from "@/lib/api/jobs";
import { marketplacePort } from "@/lib/api/marketplace-port";
import { ownerNotificationsPort } from "@/lib/api/owner-notifications-port";
import { paymentProcessorsPort } from "@/lib/api/payment-processors-port";
import { paymentRecordsPort } from "@/lib/api/payment-records-port";
import { paymentRefundsPort } from "@/lib/api/payment-refunds-port";
import { platformAdminSettingsPort } from "@/lib/api/platform-admin-settings-port";
import { purchaseInvoicesPort } from "@/lib/api/purchase-invoices-port";
import { reviewBoosterPort } from "@/lib/api/review-booster-port";
import { smsTopupPort } from "@/lib/api/sms-topup-port";
import { stripeAccountPort } from "@/lib/api/stripe-account-port";
import { stripeRefundsPort } from "@/lib/api/stripe-refunds-port";
import { subscriptionsPort } from "@/lib/api/subscriptions-port";
import { log } from "@/lib/evlog";
import { productImagesPort } from "@/lib/api/product-images";
import { apiUrls } from "@/lib/api/urls";
import { billingPort } from "@/lib/billing/billing-port";
import { runReservationEffects } from "@/lib/billing/reservation-effects";
import { reportServerError } from "@/lib/error-tracking";
import { getHostedBy } from "@/lib/hosting";
import { tulipInsurancePort } from "@/lib/integrations/tulip/insurance-port";
import { getStorePlan } from "@/lib/plan-limits";
import { canUseAiVisibility } from "@/lib/ai-visibility/entitlement";
import { aiModelOf } from "@/lib/ai/content-report-model";
import { apiStorage } from "@/lib/storage/api-storage";
import { isSmsConfigured } from "@/lib/sms/client";
import { getStripe, isConnectConfigured } from "@/lib/stripe/client";
import { newStorePort } from "@/lib/stores/new-store-port";
import { signedDocumentsPort } from "@/lib/signing/signed-documents-port";

/**
 * What the app lends the agent-ready API (packages/api platform/ports.ts).
 * Every transport (RPC, OpenAPI, MCP, uploads) passes this same object.
 */
export const apiPorts: ApiPorts = {
  planFeatures: async (storeId) => {
    const plan = await getStorePlan(storeId);
    return { apiAccess: plan.features.apiAccess };
  },
  aiVisibility: (storeId) => canUseAiVisibility({ id: storeId }),
  aiModel: aiModelOf,
  storage: apiStorage,
  afterCommit: runAfterCommit,
  account: accountPort,
  ai: aiPort,
  urls: apiUrls,
  runReservationEffects,
  insurance: tulipInsurancePort,
  dispatchEffects: dispatchApiEffects,
  dispatchJobs: dispatchApiJobs,
  productImages: productImagesPort,
  newStores: newStorePort,
  hostedBy: getHostedBy,
  stripeConnect: () => (isConnectConfigured() ? getStripe() : null),
  stripeAccount: stripeAccountPort,
  paymentProcessors: paymentProcessorsPort,
  billing: billingPort,
  billingSettings: billingSettingsPort,
  subscriptions: subscriptionsPort,
  depositHolds: depositHoldsPort,
  paymentRecords: paymentRecordsPort,
  paymentRefunds: paymentRefundsPort,
  stripeRefunds: stripeRefundsPort,
  ownerNotifications: ownerNotificationsPort,
  reviewBooster: reviewBoosterPort,
  marketplace: marketplacePort,
  platformAdminSettings: platformAdminSettingsPort,
  invoices: invoicesPort,
  purchaseInvoices: purchaseInvoicesPort,
  integrationRequests: integrationRequestsPort,
  smsTopup: smsTopupPort,
  signedDocuments: signedDocumentsPort,
  team: {
    collaboratorLimit: async (storeId) => (await getStorePlan(storeId)).features.maxCollaborators,
    emailConfigured: isEmailConfigured,
  },
  emailConfigured: isEmailConfigured,
  smsConfigured: isSmsConfigured,
  reportError: reportServerError,
  // Through evlog, so its redaction and its drain apply too. A refusal (the MCP
  // bridge's) by its facts only: platform/refusal-log.ts.
  log: {
    error: (event) => log.error(event),
    refusal: (event) => log.warn({ apiRefusal: event }),
  },
};
