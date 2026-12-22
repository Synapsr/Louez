import { orpc } from "@/lib/orpc/react";

/** What the dashboard does about its AI features. Session-only procedures. */
export const aiMutations = {
  /** Reports content an AI made (an answer, a photo) to the team that runs Louez. */
  reportContent: () => orpc.dashboard.ai.reportContent.mutationOptions(),
  updateAdvisorSettings: () => orpc.dashboard.aiAdvisor.updateSettings.mutationOptions(),
  updatePhoneSettings: () => orpc.dashboard.ai.updatePhoneSettings.mutationOptions(),
  createCreditTopupCheckout: () => orpc.dashboard.ai.createCreditTopupCheckout.mutationOptions(),
  updateCreditsAutoTopup: () => orpc.dashboard.ai.updateCreditsAutoTopup.mutationOptions(),
  provisionVoiceNumber: () => orpc.dashboard.ai.provisionVoiceNumber.mutationOptions(),
  linkVoiceNumber: () => orpc.dashboard.ai.linkVoiceNumber.mutationOptions(),
  releaseVoiceNumber: () => orpc.dashboard.ai.releaseVoiceNumber.mutationOptions(),
};

export const aiQueries = {
  /** The member's conversations with the assistant: read again each time they are shown. */
  chats: () => ({
    ...orpc.dashboard.ai.listChats.queryOptions({ input: {} }),
    staleTime: 0,
  }),
  /** Never from the cache: the conversation may have gone on since. */
  chatMessages: (chatId: string) => ({
    ...orpc.dashboard.ai.getChatMessages.queryOptions({ input: { chatId } }),
    staleTime: 0,
    retry: false,
  }),
  /** The provider's numbers to rent, kept a few minutes per search. */
  voiceNumbers: (input: { country: string; numberFilter?: string }) => ({
    ...orpc.dashboard.ai.searchVoiceNumbers.queryOptions({ input }),
    staleTime: 5 * 60 * 1000,
    retry: false,
  }),
};
