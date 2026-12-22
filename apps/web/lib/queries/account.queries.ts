import { orpc } from "@/lib/orpc/react";

/** The signed-in user's own account and interface preferences. Session-only procedures. */
export const accountMutations = {
  dismissNotice: () => orpc.dashboard.account.dismissNotice.mutationOptions(),
  /** The user's consent to send a feature's data to an AI provider, or its withdrawal. */
  setAiDataConsent: () => orpc.dashboard.account.setAiDataConsent.mutationOptions(),
  updateInfo: () => orpc.dashboard.account.updateInfo.mutationOptions(),
  updateKeyboardShortcuts: () => orpc.dashboard.account.updateKeyboardShortcuts.mutationOptions(),
  setPassword: () => orpc.dashboard.account.setPassword.mutationOptions(),
  removePassword: () => orpc.dashboard.account.removePassword.mutationOptions(),
  /** Removes the password and ends every session of the account. */
  revokePasswordAccess: () => orpc.dashboard.account.revokePasswordAccess.mutationOptions(),
  markWhatsNewSeen: () => orpc.dashboard.account.markWhatsNewSeen.mutationOptions(),
  dismissWhatsNewFeature: () => orpc.dashboard.account.dismissWhatsNewFeature.mutationOptions(),
  /** Another store becomes the active one: load a page in full next. */
  switchStore: () => orpc.dashboard.account.switchStore.mutationOptions(),
  // The onboarding's steps on the account, before any store.
  updateProfile: () => orpc.dashboard.account.updateProfile.mutationOptions(),
  saveAcquisitionChannel: () => orpc.dashboard.account.saveAcquisitionChannel.mutationOptions(),
  acknowledgeReeentIntro: () => orpc.dashboard.account.acknowledgeReeentIntro.mutationOptions(),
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
