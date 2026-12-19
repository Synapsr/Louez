/**
 * The person's message a chat request adds to the stored conversation: the
 * last one, when it is theirs. A retry (`regenerate-message`) sends the same
 * question again: it is added only if the failed request never stored it
 * (refused by a limit, say), that is when the conversation's last stored
 * question is not this one.
 */
export const userMessageToSave = (
  messages: readonly { role: string; content: string }[],
  trigger: string | undefined,
  lastStoredQuestion: string | null,
): string | null => {
  const last = messages[messages.length - 1];
  if (last?.role !== "user") return null;
  if (trigger === "regenerate-message" && lastStoredQuestion === last.content) return null;
  return last.content;
};
