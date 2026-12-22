import { orpc } from "@/lib/orpc/react";

export const smsMutations = {
  /** The Stripe page where a pack of SMS credits is paid. */
  createTopupCheckout: () => orpc.dashboard.sms.createTopupCheckout.mutationOptions(),
};
