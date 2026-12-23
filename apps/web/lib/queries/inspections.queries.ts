import { orpc } from "@/lib/orpc/react";

/** A reservation's inspections, drafted and completed, and the store's rules for them. */
export const inspectionsMutations = {
  create: () => orpc.dashboard.inspections.create.mutationOptions(),
  complete: () => orpc.dashboard.inspections.complete.mutationOptions(),
  updateSettings: () => orpc.dashboard.inspections.updateSettings.mutationOptions(),
};
