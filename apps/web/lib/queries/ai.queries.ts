import { orpc } from "@/lib/orpc/react";

/** What the dashboard does about its AI features. Session-only procedures. */
export const aiMutations = {
  /** Reports content an AI made (an answer, a photo) to the team that runs Louez. */
  reportContent: () => orpc.dashboard.ai.reportContent.mutationOptions(),
};
