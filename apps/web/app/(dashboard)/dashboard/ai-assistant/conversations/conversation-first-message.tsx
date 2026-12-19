"use client";

import { useTranslations } from "next-intl";

import { cn } from "@louez/utils";

import { isSilentCall } from "@/components/dashboard/util.advisor-conversation";

import type { ConversationListItem } from "./use-conversation-meta";

interface ConversationFirstMessageProps {
  conversation: ConversationListItem;
  /** Rows keep the message on one line, mobile cards give it two; both show the channel as an icon tile. */
  variant: "row" | "card";
}

/** The customer's first words (quoted, so italic), or "Call with no exchange", then the customer's name when known. */
export const ConversationFirstMessage = ({
  conversation,
  variant,
}: ConversationFirstMessageProps) => {
  const t = useTranslations("dashboard.settings.aiAdvisor.conversations");
  const silent = isSilentCall(conversation);

  return (
    <div className="min-w-0 space-y-xxs">
      <p
        className={cn(
          "text-muted-foreground text-body-m",
          variant === "row" ? "truncate" : "line-clamp-2",
          !silent && conversation.firstUserMessage && "italic",
        )}
      >
        {silent ? t("silentCall") : conversation.firstUserMessage || "—"}
      </p>
      {conversation.customerName && (
        <p className="text-foreground/70 truncate text-body-s font-medium">
          {conversation.customerName}
        </p>
      )}
    </div>
  );
};
