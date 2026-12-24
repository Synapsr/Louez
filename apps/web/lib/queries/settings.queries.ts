import { orpc } from "@/lib/orpc/react";

export const settingsMutations = {
  /** What platform staff set on the store: its trial, discount and billing. */
  updatePlatformAdmin: () => orpc.dashboard.platformAdmin.updateStoreSettings.mutationOptions(),
  /** Development only: replays the invoicing setup from its first step. */
  resetInvoicingSetup: () => orpc.dashboard.settings.resetInvoicingSetup.mutationOptions(),
  /** The reservation table's columns the store's members start from. */
  updateReservationList: () => orpc.dashboard.settings.updateReservationList.mutationOptions(),
};
