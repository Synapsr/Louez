import { orpc } from "@/lib/orpc/react";

/** The processors a store connects with its own key, and those that take its payments and deposits. */
export const paymentProcessorsMutations = {
  connect: () => orpc.dashboard.paymentProcessors.connect.mutationOptions(),
  choose: () => orpc.dashboard.paymentProcessors.choose.mutationOptions(),
  chooseForDeposits: () => orpc.dashboard.paymentProcessors.chooseForDeposits.mutationOptions(),
  disconnect: () => orpc.dashboard.paymentProcessors.disconnect.mutationOptions(),
};
