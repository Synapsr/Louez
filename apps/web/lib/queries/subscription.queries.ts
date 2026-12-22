import { skipToken } from "@tanstack/react-query";

import type { PlanChange } from "@louez/api/contracts/subscriptions";

import { orpc } from "@/lib/orpc/react";

export const subscriptionQueries = {
  /**
   * Stripe's preview of a plan change, read each time its dialog opens (null while it is
   * closed): the prorated amount moves with the clock, and a failed preview is shown,
   * not retried.
   */
  planChangePreview: (input: PlanChange | null) =>
    orpc.dashboard.subscriptions.previewPlanChange.queryOptions({
      input: input ?? skipToken,
      staleTime: 0,
      gcTime: 0,
      retry: false,
      refetchOnWindowFocus: false,
    }),
};

/** The store's Louez plan, bought, changed and ended from the plan pages. */
export const subscriptionMutations = {
  createCheckout: () => orpc.dashboard.subscriptions.createCheckout.mutationOptions(),
  changePlan: () => orpc.dashboard.subscriptions.changePlan.mutationOptions(),
  keepCurrentPlan: () => orpc.dashboard.subscriptions.keepCurrentPlan.mutationOptions(),
  openCustomerPortal: () => orpc.dashboard.subscriptions.openCustomerPortal.mutationOptions(),
  openBillingPortal: () => orpc.dashboard.subscriptions.openBillingPortal.mutationOptions(),
  cancel: () => orpc.dashboard.subscriptions.cancel.mutationOptions(),
  switchToPayAsYouGo: () => orpc.dashboard.subscriptions.switchToPayAsYouGo.mutationOptions(),
  reactivate: () => orpc.dashboard.subscriptions.reactivate.mutationOptions(),
};
