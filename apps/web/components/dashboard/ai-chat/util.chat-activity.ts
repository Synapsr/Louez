/**
 * How the chat names a conversation and when it was last active. Pure: the
 * history rail, the page's title line and the modal's header share it.
 */

/**
 * The titles the server stores when it has nothing better (`listChats`'s
 * "Untitled", `/api/chat`'s "New conversation"): the chat shows its own
 * "Nouvelle conversation" for them instead of English.
 */
const DEFAULT_TITLES: ReadonlySet<string> = new Set(["Untitled", "New conversation"]);

export const isDefaultChatTitle = (title: string | null | undefined) =>
  !title?.trim() || DEFAULT_TITLES.has(title.trim());

/**
 * A conversation's title as the server makes it (`/api/chat`: the first
 * message, cut at 100 characters), from the messages on screen, or null
 * when there is none yet.
 */
export function conversationTitleOf(
  messages: readonly { role: string; parts: readonly { type: string; text?: string }[] }[],
): string | null {
  const first = messages.find((message) => message.role === "user");
  const content = first?.parts
    .filter((part) => part.type === "text")
    .map((part) => part.text ?? "")
    .join("\n")
    .trim();
  if (!content) return null;
  const title = content.slice(0, 100);
  return isDefaultChatTitle(title) ? null : title;
}

/** Which day a moment falls on, from `now`, in the browser's time zone. */
export function activityDay(at: Date, now: Date): "today" | "yesterday" | "earlier" {
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterdayStart = new Date(todayStart);
  yesterdayStart.setDate(todayStart.getDate() - 1);
  if (at.getTime() >= todayStart.getTime()) return "today";
  if (at.getTime() >= yesterdayStart.getTime()) return "yesterday";
  return "earlier";
}
