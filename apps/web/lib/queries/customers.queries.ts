import { orpc } from "@/lib/orpc/react";

/** The store's customers: added, edited, annotated and deleted from the dashboard. */
export const customersMutations = {
  create: () => orpc.dashboard.customers.create.mutationOptions(),
  update: () => orpc.dashboard.customers.update.mutationOptions(),
  updateNotes: () => orpc.dashboard.customers.updateNotes.mutationOptions(),
  delete: () => orpc.dashboard.customers.delete.mutationOptions(),
};
