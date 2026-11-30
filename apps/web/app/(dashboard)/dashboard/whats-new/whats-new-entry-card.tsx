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
  /** The demo's side from a tablet up: the feed alternates, starting on the
   *  right under the lead (whose demo is on the left). A phone stacks it. */
  mediaSide?: "start" | "end";
}

/**
 * One entry of a month, as a compact lead: a window of the same size on every
 * card (the demo as it is, or the entry's icon on the sky), large enough to
 * read the demo — on the left over almost half the card, on top on a phone —
 * and the words beside it — category and date, the title, two lines of the
 * description. The whole card opens the entry; the demo keeps its own click.
 *
 * Two states, told apart by the corner and the relief, never by fading the
 * words: every card reads as clearly as the lead. Unread: a raised card, a
 * blue dot ("Non lue" for screen readers) and "Marquer comme lue" under the
 * description. Read: the card lies flat and a quiet « Lue » takes the control's place.
 */
export const WhatsNewEntryCard = ({
  announcement,
  isUnread = false,
  mediaSide = "start",
}: WhatsNewEntryCardProps) => {
  const t = useTranslations("dashboard.whatsNew");
  const format = useFormatter();
  const anchorId = useWhatsNewAnchorId();
  const { markSeen } = useWhatsNew();

  const category = WHATS_NEW_CATEGORIES[announcement.category];
  const title = t(announcement.titleKey);

  return (
    <article
      className={cn(
        "group relative isolate grid min-w-0 scroll-mt-24 grid-cols-1 gap-3 overflow-hidden rounded-[20px] border p-2 transition-[background-color,box-shadow] duration-200 sm:items-center sm:gap-6",
        mediaSide === "start"
          ? "sm:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]"
          : "sm:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]",
        isUnread
          ? "bg-card border-border/70 shadow-card hover:shadow-raised"
          : "bg-card border-border/60 hover:shadow-card",
        anchorId === announcement.id && "ring-primary/60 ring-2 ring-offset-4",
      )}
      id={announcement.id}
    >
      <WhatsNewEntryWindow
        announcement={announcement}
        className={cn("w-full", mediaSide === "end" && "sm:order-last")}
        label={title}
      />

      <div
        className={cn(
          "flex min-w-0 flex-col gap-1 px-2 pb-2 sm:gap-1.5 sm:px-0 sm:py-2",
          mediaSide === "start" ? "sm:pe-3" : "sm:ps-3",
        )}
      >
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
        </div>

        <h3 className="text-foreground text-[15px] leading-snug font-semibold tracking-[-0.01em] text-balance sm:text-lg">
          <Link
            className="focus-visible:ring-ring decoration-foreground/30 rounded-sm underline-offset-4 outline-none after:absolute after:inset-0 after:content-[''] group-hover:underline focus-visible:ring-2"
            href={getWhatsNewDetailHref(announcement.id)}
          >
            {title}
          </Link>
        </h3>

        <p className="text-muted-foreground line-clamp-2 text-[13px] leading-relaxed text-pretty sm:text-[15px]">
          {t(announcement.descriptionKey)}
        </p>

        {/* After the words, where reading ends: the line has room for its
            label on a phone too. Once read, a quiet « Lue » keeps the place. */}
        {isUnread ? (
          <Button
            className="text-muted-foreground hover:text-foreground relative z-10 -ml-2 self-start font-medium"
            onClick={() => markSeen(announcement.id)}
            size="xs"
            variant="ghost"
          >
            <Check />
            {t("markAsRead")}
          </Button>
        ) : (
          <span className="text-muted-foreground/70 inline-flex h-7 items-center gap-1.5 self-start text-xs font-medium">
            <Check aria-hidden className="size-3.5" />
            {t("read")}
          </span>
        )}
      </div>
    </article>
  );
};
