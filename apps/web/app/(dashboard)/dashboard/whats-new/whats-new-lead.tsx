"use client";

import Link from "next/link";

import { Check } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import { Badge, Button, DialogIcon } from "@louez/ui";
import { AccentSparklesIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

import { WhatsNewEntryThumbnail } from "@/components/dashboard/whats-new-entry-thumbnail";
import { useWhatsNew } from "@/hooks/use-whats-new";

import {
  getWhatsNewDetailHref,
  parseWhatsNewDate,
  WHATS_NEW_CATEGORIES,
  type WhatsNewAnnouncement,
} from "@/lib/whats-new.constants";

import { useWhatsNewAnchorId } from "./use-whats-new-anchor";
import { lightOfAnnouncement } from "./whats-new-entry-window";

interface WhatsNewLeadProps {
  announcement: WhatsNewAnnouncement;
  /** Never opened by this user — a dot before the date says so. */
  isUnread?: boolean;
}

/**
 * The entry that opens the changelog, wide: its demo as the cover, edge to
 * edge, or — without a demo — its own Lumière with its icon on the white key
 * (the same light as on its card), its words in full beside it on the white
 * card. The feed below leaves it out, so it never shows twice.
 */
export const WhatsNewLead = ({ announcement, isUnread = false }: WhatsNewLeadProps) => {
  const t = useTranslations("dashboard.whatsNew");
  const format = useFormatter();
  const anchorId = useWhatsNewAnchorId();
  const { markSeen } = useWhatsNew();

  const category = WHATS_NEW_CATEGORIES[announcement.category];
  const title = t(announcement.titleKey);
  const Icon = announcement.icon ?? AccentSparklesIcon;

  return (
    <article
      className={cn(
        "group bg-card shadow-card hover:shadow-hairline-hover relative isolate grid min-w-0 scroll-mt-24 grid-cols-1 gap-2 overflow-hidden rounded-2xl p-2 transition-shadow duration-200 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]",
        anchorId === announcement.id && "ring-primary/60 ring-2 ring-offset-4",
      )}
      id={announcement.id}
    >
      {/* The cover, its corner concentric with the card's (16 − the 8px
          padding): the demo as it is, or the entry's Lumière at full
          strength with its icon on the white key. */}
      {announcement.media ? (
        <div className="relative isolate flex items-center overflow-hidden rounded-[8px]">
          <WhatsNewEntryThumbnail
            className="w-full rounded-[inherit] *:rounded-[inherit] dark:[&_video]:brightness-[0.9]"
            label={title}
            media={announcement.media}
          />
        </div>
      ) : (
        <div
          className={cn(
            "sky sky-drift relative isolate flex min-h-44 items-center justify-center overflow-hidden rounded-[8px] p-4 sm:p-7",
            lightOfAnnouncement(announcement.id),
          )}
        >
          <DialogIcon className="mb-0">
            <Icon />
          </DialogIcon>
        </div>
      )}

      <div className="flex min-w-0 flex-col justify-center gap-2 px-3 pt-2 pb-4 sm:px-6 sm:py-6">
        <div className="flex min-h-7 flex-wrap items-center gap-x-2 gap-y-1">
          {isUnread && (
            <span className="bg-notification size-2 shrink-0 rounded-full">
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
        <h2 className="text-foreground text-xl leading-tight font-semibold tracking-[-0.015em] text-balance sm:text-2xl">
          <Link
            className="focus-visible:ring-ring rounded-sm outline-none after:absolute after:inset-0 after:content-[''] focus-visible:ring-2"
            href={getWhatsNewDetailHref(announcement.id)}
          >
            {title}
          </Link>
        </h2>
        <p className="text-muted-foreground text-sm leading-relaxed text-pretty sm:text-[15px]">
          {t(announcement.descriptionKey)}
        </p>
        {/* After the words, as on the feed's cards. */}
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
          <span className="text-muted-foreground inline-flex h-7 items-center gap-1.5 self-start text-xs font-medium">
            <Check aria-hidden className="size-3.5" />
            {t("read")}
          </span>
        )}
      </div>
    </article>
  );
};
