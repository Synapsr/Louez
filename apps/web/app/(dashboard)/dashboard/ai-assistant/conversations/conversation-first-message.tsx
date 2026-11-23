"use client";

import { useTranslations } from "next-intl";
import { MessagesSquare, Phone } from "lucide-react";

import { cn } from "@louez/utils";

import { isSilentCall } from "@/components/dashboard/util.advisor-conversation";

import type { ConversationListItem } from "./use-conversation-meta";

interface ConversationFirstMessageProps {
  conversation: ConversationListItem;
  /** Mobile cards give the message two lines and show the channel as an icon instead. */
  variant: "row" | "card";
}

/** The customer's first words (quoted, so italic), or "Call with no exchange", then the channel. */
export const ConversationFirstMessage = ({ conversation, variant }: ConversationFirstMessageProps) => {
  const t = useTranslations("dashboard.settings.aiAdvisor.conversations");
  const silent = isSilentCall(conversation);
  const isPhone = conversation.channel === "phone";
  const ChannelIcon = isPhone ? Phone : MessagesSquare;

  return (
    <div className="min-w-0 space-y-0.5">
      <p
        className={cn(
          "text-muted-foreground text-sm",
          variant === "row" ? "truncate" : "line-clamp-2",
          !silent && conversation.firstUserMessage && "italic",
        )}
      >
        {silent ? t("silentCall") : conversation.firstUserMessage || "—"}
      </p>
      {(variant === "row" || conversation.customerName) && (
        <p className="text-foreground/70 flex min-w-0 items-center gap-1.5 text-xs font-medium">
          {variant === "row" && (
            <>
              <ChannelIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="shrink-0">{isPhone ? t("channelPhone") : t("channelWeb")}</span>
            </>
          )}
          {conversation.customerName && (
            <span className="truncate">
              {variant === "row" && "· "}
              {conversation.customerName}
            </span>
          )}
        </p>
      )}
    </div>
  );
};
