"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { ChevronRight } from "lucide-react";

import { Button, TableCell, TableRow } from "@louez/ui";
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

interface ConversationRowProps {
  conversation: ConversationListItem;
  onOpen: (id: string) => void;
}

/**
 * One conversation in the desktop table. The whole row opens the sheet on
 * click; the visible "View" link is its keyboard stop (and opens a new tab on
 * a modified click). The reservation link stays a separate stop.
 */
export const ConversationRow = ({ conversation, onOpen }: ConversationRowProps) => {
  const t = useTranslations("dashboard.settings.aiAdvisor.conversations");
  const tCommon = useTranslations("common");
  const meta = useConversationMeta();
  const isPhone = conversation.channel === "phone";
  const channel = isPhone ? t("channelPhone") : t("channelWeb");
  const silent = isSilentCall(conversation);
  const date = meta.date(conversation);

  return (
    <TableRow
      className={cn(
        "cursor-pointer",
        "has-[[data-row-link]:focus-visible]:bg-primary/5 has-[[data-row-link]:focus-visible]:ring-2 has-[[data-row-link]:focus-visible]:ring-inset has-[[data-row-link]:focus-visible]:ring-ring",
        // Nobody spoke: the row recedes, its "View" stays readable.
        silent && "[&>td:not(:last-child)]:opacity-60",
      )}
      onClick={() => onOpen(conversation.id)}
    >
      <TableCell className="w-px py-l text-body-m whitespace-nowrap">
        <time dateTime={new Date(conversation.createdAt).toISOString()} className="flex flex-col">
          <span>{meta.day(conversation)}</span>
          <span className="text-muted-foreground text-body-s">{meta.time(conversation)}</span>
        </time>
      </TableCell>
      {/* The channel in words, its sky tile before: chat on Lagon, call on Nuit. */}
      <TableCell className="w-px py-l whitespace-nowrap">
        <span className="inline-flex items-center gap-m text-body-m">
          <ConversationChannelTile channel={conversation.channel} />
          {channel}
        </span>
      </TableCell>
      <TableCell className="max-w-0 w-full py-l">
        <ConversationFirstMessage conversation={conversation} variant="row" />
      </TableCell>
      <TableCell className="py-l text-body-m tabular-nums">{meta.exchange(conversation)}</TableCell>
      <TableCell className="py-l text-body-m tabular-nums">{meta.credits(conversation)}</TableCell>
      <TableCell className="py-l">
        <AdvisorConversationOutcome
          outcome={getConversationOutcome(conversation)}
          reservationId={conversation.reservationId}
          reservationNumber={conversation.reservationNumber}
        />
      </TableCell>
      <TableCell className="py-l text-right">
        <Button
          variant="ghost"
          size="sm"
          data-row-link
          render={<Link href={conversationHref(conversation.id)} scroll={false} />}
          onClick={(event) => {
            event.stopPropagation();
            if (!isPlainLeftClick(event)) return;
            event.preventDefault();
            onOpen(conversation.id);
          }}
        >
          {tCommon("view")}
          <span className="sr-only">{date}</span>
          <ChevronRight className="h-4 w-4" />
        </Button>
      </TableCell>
    </TableRow>
  );
};
