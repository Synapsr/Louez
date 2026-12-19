"use client";

import { useFormatter, useTranslations } from "next-intl";

import type { AdvisorConversationsListOutput } from "@louez/validations";

import { formatCallDuration } from "@/components/dashboard/util.advisor-conversation";

export type ConversationListItem = AdvisorConversationsListOutput["conversations"][number];

/** The short texts a list row and a mobile card share: date, exchange, credits. */
export const useConversationMeta = () => {
  const t = useTranslations("dashboard.settings.aiAdvisor.conversations");
  const format = useFormatter();

  return {
    date: (conversation: ConversationListItem) =>
      format.dateTime(new Date(conversation.createdAt), {
        dateStyle: "medium",
        timeStyle: "short",
      }),
    // The table stacks them: the day, the time under it, so the column stays narrow.
    day: (conversation: ConversationListItem) =>
      format.dateTime(new Date(conversation.createdAt), { dateStyle: "medium" }),
    time: (conversation: ConversationListItem) =>
      format.dateTime(new Date(conversation.createdAt), { timeStyle: "short" }),
    // A chat is measured in messages, a call in minutes.
    exchange: (conversation: ConversationListItem) =>
      conversation.channel === "phone"
        ? conversation.durationSeconds !== null
          ? formatCallDuration(conversation.durationSeconds)
          : "—"
        : t("messageCount", { count: conversation.messageCount }),
    credits: (conversation: ConversationListItem) =>
      conversation.creditsUsed > 0
        ? t("creditsUsed", {
            count: format.number(conversation.creditsUsed, { maximumFractionDigits: 1 }),
          })
        : "—",
  };
};

/** A click the page handles itself; modified clicks keep the link's new-tab behaviour. */
export const isPlainLeftClick = (event: {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}) => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

export const conversationHref = (id: string) =>
  `/dashboard/ai-assistant/conversations?conversation=${id}`;
