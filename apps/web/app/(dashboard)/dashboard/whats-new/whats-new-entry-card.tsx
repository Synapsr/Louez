"use client";

import Link from "next/link";

import { Check } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import { Badge, Button } from "@louez/ui";
import { cn } from "@louez/utils";

import { useWhatsNew } from "@/hooks/use-whats-new";

import {
  getWhatsNewDetailHref,
  parseWhatsNewDate,
  WHATS_NEW_CATEGORIES,
  type WhatsNewAnnouncement,
} from "@/lib/whats-new.constants";

import { useWhatsNewAnchorId } from "./use-whats-new-anchor";
import { WhatsNewEntryWindow } from "./whats-new-entry-window";

interface WhatsNewEntryCardProps {
  announcement: WhatsNewAnnouncement;
  /** Never opened by this user. */
  isUnread?: boolean;
}

/**
 * One entry of a month, as a compact lead: a window of the same size on every
 * card (the demo as it is, or the entry's icon on the sky) on the left, the
 * words on the right — category and date, the title, two lines of the
 * description. The whole card opens the entry; the demo keeps its own click.
 *
 * Two states, told apart at a glance. Unread: a raised card, a blue dot
 * ("Non lue" for screen readers), the title in full ink and "Marquer comme
 * lue" at the top right. Read: the card lies flat, the picture steps back, the
 * title softens and a quiet check takes the control's place.
 */
export const WhatsNewEntryCard = ({ announcement, isUnread = false }: WhatsNewEntryCardProps) => {
  const t = useTranslations("dashboard.whatsNew");
  const format = useFormatter();
  const anchorId = useWhatsNewAnchorId();
  const { markSeen } = useWhatsNew();

  const category = WHATS_NEW_CATEGORIES[announcement.category];
  const title = t(announcement.titleKey);

  return (
    <article
      className={cn(
        "group relative isolate grid min-w-0 scroll-mt-24 grid-cols-[7rem_minmax(0,1fr)] items-start gap-3 overflow-hidden rounded-[20px] border p-2 transition-[background-color,box-shadow] duration-200 sm:grid-cols-[15rem_minmax(0,1fr)] sm:items-center sm:gap-5",
        isUnread
          ? "bg-card border-border/70 shadow-card hover:shadow-raised"
          : "bg-card/60 border-border/60 hover:bg-card hover:shadow-card",
        anchorId === announcement.id && "ring-primary/60 ring-2 ring-offset-4",
      )}
      id={announcement.id}
    >
      <WhatsNewEntryWindow
        announcement={announcement}
        className="w-full max-sm:rounded-[12px] max-sm:[&_[data-slot=dialog-icon]]:size-10 max-sm:[&_[data-slot=dialog-icon]]:rounded-xl max-sm:[&_[data-slot=dialog-icon]_svg]:size-5"
        isRead={!isUnread}
        label={title}
      />

      <div className="flex min-w-0 flex-col gap-1 py-0.5 pe-1 sm:gap-1.5 sm:py-2 sm:pe-3">
        <div className="flex min-h-7 flex-wrap items-center gap-x-2 gap-y-1">
          {isUnread && (
            <span className="bg-primary size-2 shrink-0 rounded-full">
              <span className="sr-only">{t("unread")}</span>
            </span>
          )}
          <Badge size="sm" variant={category.badgeVariant}>
            {t(category.labelKey)}
          </Badge>
          <time className="text-muted-foreground text-xs" dateTime={announcement.date}>
            {format.dateTime(parseWhatsNewDate(announcement.date), { dateStyle: "medium" })}
          </time>
          {isUnread ? (
            <Button
              aria-label={t("markAsRead")}
              className="text-muted-foreground hover:text-foreground relative z-10 -my-1 ml-auto -mr-1.5 font-medium max-sm:bg-well max-sm:text-foreground max-sm:size-7 max-sm:rounded-full max-sm:px-0"
              onClick={() => markSeen(announcement.id)}
              size="xs"
              title={t("markAsRead")}
              variant="ghost"
            >
              <Check />
              {/* A phone keeps the check alone: the line would wrap. */}
              <span className="max-sm:sr-only">{t("markAsRead")}</span>
            </Button>
          ) : (
            <Check aria-hidden className="text-muted-foreground/40 ml-auto size-4" />
          )}
        </div>

        <h3
          className={cn(
            "text-[15px] leading-snug tracking-[-0.01em] text-balance sm:text-lg",
            isUnread ? "text-foreground font-semibold" : "text-foreground/80 font-medium",
          )}
        >
          <Link
            className="focus-visible:ring-ring decoration-foreground/30 rounded-sm underline-offset-4 outline-none after:absolute after:inset-0 after:content-[''] group-hover:underline focus-visible:ring-2"
            href={getWhatsNewDetailHref(announcement.id)}
          >
            {title}
          </Link>
        </h3>

        <p className="text-muted-foreground line-clamp-2 text-[13px] leading-relaxed text-pretty sm:text-sm">
          {t(announcement.descriptionKey)}
        </p>
      </div>
    </article>
  );
};
