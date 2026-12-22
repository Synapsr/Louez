import { orpc } from "@/lib/orpc/react";

/** A reservation's inspections, drafted, completed and signed, and the store's rules for them. */
export const inspectionsMutations = {
  create: () => orpc.dashboard.inspections.create.mutationOptions(),
  complete: () => orpc.dashboard.inspections.complete.mutationOptions(),
  sign: () => orpc.dashboard.inspections.sign.mutationOptions(),
  updateSettings: () => orpc.dashboard.inspections.updateSettings.mutationOptions(),
};
