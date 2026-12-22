import { orpc } from "@/lib/orpc/react";

/** The store's promo codes, written from their settings and from a partner's form. */
export const promoCodesMutations = {
  create: () => orpc.dashboard.promoCodes.create.mutationOptions(),
  update: () => orpc.dashboard.promoCodes.update.mutationOptions(),
  toggle: () => orpc.dashboard.promoCodes.toggle.mutationOptions(),
  delete: () => orpc.dashboard.promoCodes.delete.mutationOptions(),
};
