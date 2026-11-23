"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { ChevronRight, MessagesSquare, Phone } from "lucide-react";

import { Button, TableCell, TableRow } from "@louez/ui";
import { cn } from "@louez/utils";

import { AdvisorConversationOutcome } from "@/components/dashboard/advisor-conversation-outcome";
import { DashboardIconTile } from "@/components/dashboard/shared/dashboard-icon-tile";
import { getConversationOutcome, isSilentCall } from "@/components/dashboard/util.advisor-conversation";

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
        "has-[[data-row-link]:focus-visible]:bg-primary/5 has-[[data-row-link]:focus-visible]:shadow-[inset_3px_0_0_var(--color-primary)]",
        // Nobody spoke: the row recedes, its "View" stays readable.
        silent && "[&>td:not(:last-child)]:opacity-60",
      )}
      onClick={() => onOpen(conversation.id)}
    >
      {/* The channel at a glance: a chat bubble or a phone. */}
      <TableCell className="w-px py-3 pe-0" title={channel}>
        <DashboardIconTile icon={isPhone ? Phone : MessagesSquare} size="sm" />
        <span className="sr-only">{channel}</span>
      </TableCell>
      <TableCell className="w-px py-3 text-sm whitespace-nowrap">
        <time dateTime={new Date(conversation.createdAt).toISOString()} className="flex flex-col">
          <span>{meta.day(conversation)}</span>
          <span className="text-muted-foreground text-xs">{meta.time(conversation)}</span>
        </time>
      </TableCell>
      <TableCell className="max-w-0 w-full py-3">
        <ConversationFirstMessage conversation={conversation} variant="row" />
      </TableCell>
      <TableCell className="py-3 text-sm tabular-nums">{meta.exchange(conversation)}</TableCell>
      <TableCell className="py-3 text-sm tabular-nums">{meta.credits(conversation)}</TableCell>
      <TableCell className="py-3">
        <AdvisorConversationOutcome
          outcome={getConversationOutcome(conversation)}
          reservationId={conversation.reservationId}
          reservationNumber={conversation.reservationNumber}
        />
      </TableCell>
      <TableCell className="py-3 pe-0 text-right">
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
