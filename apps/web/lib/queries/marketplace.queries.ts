import { orpc } from "@/lib/orpc/react";

/** The store's marketplace channel, and the directory listing that may be its own. */
export const marketplaceMutations = {
  enable: () => orpc.dashboard.marketplace.enable.mutationOptions(),
  disable: () => orpc.dashboard.marketplace.disable.mutationOptions(),
  confirmClaim: () => orpc.dashboard.marketplace.confirmClaim.mutationOptions(),
  dismissClaim: () => orpc.dashboard.marketplace.dismissClaim.mutationOptions(),
};
