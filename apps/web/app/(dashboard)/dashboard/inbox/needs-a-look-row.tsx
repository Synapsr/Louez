"use client";

import type { ComponentType } from "react";

import { ChevronRight } from "lucide-react";
import { useFormatter, useNow, useTranslations } from "next-intl";

import { Badge } from "@louez/ui";
import {
  CreditNoteLineIcon,
  DepositLineIcon,
  DisputeLineIcon,
  HelpLineIcon,
  InvitationLineIcon,
  InvoiceLineIcon,
  MessageNotSentLineIcon,
  PartnerLineIcon,
  RefundLineIcon,
} from "@louez/ui/icons";

import type { NeedsALookItem, NeedsALookType } from "@/lib/inbox/needs-a-look";
import type { NeedsALookDisplay } from "@/lib/inbox/needs-a-look-display";

/** Each kind's line icon (Nucleo), in the row's slot: what it is about, read at a glance. */
const NEEDS_A_LOOK_ICONS: Record<NeedsALookType, ComponentType<{ className?: string }>> = {
  refund_unconfirmed: RefundLineIcon,
  refund_undone: RefundLineIcon,
  credit_note_not_issued: CreditNoteLineIcon,
  deposit_unconfirmed: DepositLineIcon,
  deposit_release_failed: DepositLineIcon,
  deposit_return_overdue: DepositLineIcon,
  dispute_open: DisputeLineIcon,
  einvoice_rejected: InvoiceLineIcon,
  message_not_sent: MessageNotSentLineIcon,
  invitation_not_sent: InvitationLineIcon,
  operation_unknown: HelpLineIcon,
  partner_payout_due: PartnerLineIcon,
};

interface NeedsALookRowProps {
  item: NeedsALookItem;
  display: NeedsALookDisplay;
  onOpen: () => void;
}

/**
 * One item, a row of the list: its kind's plain icon, its title (and
 * « Urgent »), the booking · customer · amount line, how long ago, and the
 * chevron. The whole row opens the item in the drawer, where it is read and
 * acted on; the list stays where it was.
 */
export const NeedsALookRow = ({ item, display, onOpen }: NeedsALookRowProps) => {
  const t = useTranslations("dashboard.needsALook");
  const format = useFormatter();
  const now = useNow({ updateInterval: 60_000 });
  const Icon = NEEDS_A_LOOK_ICONS[item.type] ?? HelpLineIcon;

  return (
    <button
      type="button"
      onClick={onOpen}
      className="hover:bg-accent/50 focus-visible:bg-accent/50 flex w-full items-center gap-l corner-l px-l py-l text-start transition-colors outline-none"
    >
      <span className="text-muted-foreground flex size-8 shrink-0 items-center justify-center">
        <Icon className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-s">
          <span className="truncate text-body-m font-medium">
            {t(display.title.key, display.title.values)}
          </span>
          {item.severity === "critical" && (
            <Badge variant="failed" size="sm" className="shrink-0">
              {t("urgent")}
            </Badge>
          )}
        </span>
        {display.line.length > 0 && (
          <span className="text-muted-foreground block truncate text-body-m">
            {display.line.join(" · ")}
          </span>
        )}
      </span>
      <span className="text-muted-foreground shrink-0 text-body-s max-sm:hidden">
        {format.relativeTime(item.occurredAt, now)}
      </span>
      <ChevronRight aria-hidden className="text-muted-foreground size-4 shrink-0" />
    </button>
  );
};
