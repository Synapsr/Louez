"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { ChevronRight } from "lucide-react";

import { cn } from "@louez/utils";

import { ConversationChannelTile } from "@/components/dashboard/conversation-channel-tile";
import { AdvisorConversationOutcome } from "@/components/dashboard/advisor-conversation-outcome";
import {
  getConversationOutcome,
  isSilentCall,
} from "@/components/dashboard/util.advisor-conversation";

import { ConversationFirstMessage } from "./conversation-first-message";
import {
  conversationHref,
  isPlainLeftClick,
  useConversationMeta,
  type ConversationListItem,
} from "./use-conversation-meta";

interface ConversationCardProps {
  conversation: ConversationListItem;
  onOpen: (id: string) => void;
}

/**
 * One conversation on a phone: channel, date, exchange and credits, the first
 * message on two lines, the outcome. The whole card is the target.
 */
export const ConversationCard = ({ conversation, onOpen }: ConversationCardProps) => {
  const t = useTranslations("dashboard.settings.aiAdvisor.conversations");
  const tCommon = useTranslations("common");
  const meta = useConversationMeta();
  const isPhone = conversation.channel === "phone";
  const date = meta.date(conversation);

  return (
    <li
      className={cn(
        "relative flex min-h-16 items-center gap-l py-l",
        "has-[[data-row-link]:focus-visible]:bg-primary/5 has-[[data-row-link]:focus-visible]:ring-2 has-[[data-row-link]:focus-visible]:ring-inset has-[[data-row-link]:focus-visible]:ring-ring",
      )}
    >
      <div className={cn("min-w-0 flex-1 space-y-xs", isSilentCall(conversation) && "opacity-60")}>
        <div className="text-foreground/70 flex items-baseline justify-between gap-m text-body-s">
          <span className="flex min-w-0 items-center gap-s">
            <ConversationChannelTile channel={conversation.channel} />
            <span className="truncate">{date}</span>
            <span className="sr-only">{isPhone ? t("channelPhone") : t("channelWeb")}</span>
          </span>
          <span className="shrink-0 tabular-nums">
            {meta.exchange(conversation)} · {meta.credits(conversation)}
          </span>
        </div>
        <ConversationFirstMessage conversation={conversation} variant="card" />
        <AdvisorConversationOutcome
          outcome={getConversationOutcome(conversation)}
          reservationId={conversation.reservationId}
          reservationNumber={conversation.reservationNumber}
        />
      </div>
      <ChevronRight className="text-muted-foreground h-4 w-4 shrink-0" aria-hidden="true" />
      {/* Stretched over the card; the reservation link sits above it. */}
      <Link
        data-row-link
        href={conversationHref(conversation.id)}
        scroll={false}
        aria-label={`${tCommon("view")} · ${isPhone ? t("channelPhone") : t("channelWeb")} · ${date}`}
        className="absolute inset-0 corner-m focus-visible:outline-none"
        onClick={(event) => {
          if (!isPlainLeftClick(event)) return;
          event.preventDefault();
          onOpen(conversation.id);
        }}
      />
    </li>
  );
};
