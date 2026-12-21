import type { ApiPorts } from "@louez/api";
import { isEmailConfigured } from "@louez/email";

import { runAfterCommit } from "@/lib/api/after-commit";
import { depositHoldsPort } from "@/lib/api/deposit-holds-port";
import { dispatchApiEffects } from "@/lib/api/effects";
import { dispatchApiJobs } from "@/lib/api/jobs";
import { paymentRecordsPort } from "@/lib/api/payment-records-port";
import { paymentRefundsPort } from "@/lib/api/payment-refunds-port";
import { stripeRefundsPort } from "@/lib/api/stripe-refunds-port";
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
  urls: apiUrls,
  runReservationEffects,
  insurance: tulipInsurancePort,
  dispatchEffects: dispatchApiEffects,
  dispatchJobs: dispatchApiJobs,
  productImages: productImagesPort,
  newStores: newStorePort,
  hostedBy: getHostedBy,
  stripeConnect: () => (isConnectConfigured() ? getStripe() : null),
  billing: billingPort,
  depositHolds: depositHoldsPort,
  paymentRecords: paymentRecordsPort,
  paymentRefunds: paymentRefundsPort,
  stripeRefunds: stripeRefundsPort,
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
