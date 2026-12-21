import { orpc } from "@/lib/orpc/react";

/** The signed-in user's own interface preferences. Session-only procedures. */
export const accountMutations = {
  dismissNotice: () => orpc.dashboard.account.dismissNotice.mutationOptions(),
  /** The user's consent to send a feature's data to an AI provider, or its withdrawal. */
  setAiDataConsent: () => orpc.dashboard.account.setAiDataConsent.mutationOptions(),
};
