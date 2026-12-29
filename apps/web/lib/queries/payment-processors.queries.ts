import { orpc } from "@/lib/orpc/react";

/** The processors a store connects with its own key, and the one that opens its payments. */
export const paymentProcessorsMutations = {
  connect: () => orpc.dashboard.paymentProcessors.connect.mutationOptions(),
  choose: () => orpc.dashboard.paymentProcessors.choose.mutationOptions(),
  disconnect: () => orpc.dashboard.paymentProcessors.disconnect.mutationOptions(),
};
