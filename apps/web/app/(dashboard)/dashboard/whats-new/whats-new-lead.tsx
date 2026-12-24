"use client";

import Link from "next/link";

import { Check } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import { Badge, Button, DialogIcon } from "@louez/ui";
import { AccentSparklesIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

import { WhatsNewEntryThumbnail } from "@/components/dashboard/whats-new-entry-thumbnail";
import { Ciel } from "@/components/shared/ciel";
import { useWhatsNew } from "@/hooks/use-whats-new";

import {
  getWhatsNewDetailHref,
  parseWhatsNewDate,
  WHATS_NEW_CATEGORIES,
  type WhatsNewAnnouncement,
} from "@/lib/whats-new.constants";

import { useWhatsNewAnchorId } from "./use-whats-new-anchor";
import { cielOfAnnouncement } from "./whats-new-entry-window";

interface WhatsNewLeadProps {
  announcement: WhatsNewAnnouncement;
  /** Never opened by this user — a dot before the date says so. */
  isUnread?: boolean;
}

/**
 * The entry that opens the changelog, wide: its demo as the cover, edge to
 * edge, or — without a demo — its own Ciel, live, with its icon on the white
 * key (the same sky as on its card), its words in full beside it on the white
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
        "group relative isolate grid min-w-0 grid-cols-1 gap-m overflow-hidden",
        "scroll-mt-24 corner-xl p-m",
        "bg-card shadow-card transition-shadow duration-200",
        "hover:shadow-hairline-hover md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]",
        anchorId === announcement.id && "ring-primary/60 ring-2 ring-offset-4",
      )}
      id={announcement.id}
    >
      {/* The cover, its corner concentric with the card's (16 − the 8px
          padding): the demo as it is, or the entry's Ciel, live, with its
          icon on the white key. */}
      {announcement.media ? (
        <div className="relative isolate flex items-center overflow-hidden corner-m">
          <WhatsNewEntryThumbnail
            className="w-full rounded-[inherit] *:rounded-[inherit] dark:[&_video]:brightness-[0.9]"
            label={title}
            media={announcement.media}
          />
        </div>
      ) : (
        <Ciel
          animated
          className={cn(
            "flex min-h-44 items-center justify-center",
            "corner-m p-xl",
            "sm:p-[calc(var(--space-xxl)*1.25)]",
          )}
          name={cielOfAnnouncement(announcement.id)}
        >
          <DialogIcon className="mb-zero">
            <Icon />
          </DialogIcon>
        </Ciel>
      )}

      <div
        className={cn(
          "flex min-w-0 flex-col justify-center gap-m",
          "px-l pt-m pb-xl",
          "sm:px-xxl sm:py-xxl",
        )}
      >
        <div className="flex min-h-7 flex-wrap items-center gap-x-m gap-y-xs">
          {isUnread && (
            <Badge size="count" dot variant="notification">
              {t("unread")}
            </Badge>
          )}
          <Badge size="sm" variant={category.badgeVariant}>
            {t(category.labelKey)}
          </Badge>
          <time className="text-muted-foreground text-body-s" dateTime={announcement.date}>
            {format.dateTime(parseWhatsNewDate(announcement.date), {
              dateStyle: "medium",
              timeZone: "UTC",
            })}
          </time>
        </div>
        <h2 className="text-foreground text-body-xl font-heavy text-balance sm:text-body-xxl">
          <Link
            className="focus-visible:ring-ring corner-s outline-none after:absolute after:inset-0 after:content-[''] focus-visible:ring-2"
            href={getWhatsNewDetailHref(announcement.id)}
          >
            {title}
          </Link>
        </h2>
        <p className="text-muted-foreground text-body-m text-pretty sm:text-body-m">
          {t(announcement.descriptionKey)}
        </p>
        {/* After the words, as on the feed's cards. */}
        {isUnread ? (
          <Button
            className="text-muted-foreground hover:text-foreground relative z-10 -ml-m self-start font-medium"
            onClick={() => markSeen(announcement.id)}
            size="xs"
            variant="ghost"
          >
            <Check />
            {t("markAsRead")}
          </Button>
        ) : (
          <span
            className={cn(
              "inline-flex h-7 items-center gap-s self-start",
              "text-body-s font-medium",
              "text-muted-foreground",
            )}
          >
            <Check aria-hidden className="size-3.5" />
            {t("read")}
          </span>
        )}
      </div>
    </article>
  );
};
