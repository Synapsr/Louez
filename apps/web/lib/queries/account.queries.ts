import { orpc } from "@/lib/orpc/react";

/** The signed-in user's own interface preferences. Session-only procedures. */
export const accountMutations = {
  dismissNotice: () => orpc.dashboard.account.dismissNotice.mutationOptions(),
  /** The user's consent to send a feature's data to an AI provider, or its withdrawal. */
  setAiDataConsent: () => orpc.dashboard.account.setAiDataConsent.mutationOptions(),
};

/** The signed-in user's own counts. */
export const accountQueries = {
  /**
   * The Louez app's icon badge: pending requests over every store of the
   * account. Read fresh at each poll; a failed read waits for the next one.
   */
  appBadge: () => ({
    ...orpc.dashboard.account.getAppBadge.queryOptions({ input: {} }),
    staleTime: 0,
    retry: false,
  }),
};
