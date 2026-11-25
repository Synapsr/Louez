"use client";

import Link from "next/link";

import { Check } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import { Badge, Button } from "@louez/ui";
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

interface WhatsNewEntryCardProps {
  announcement: WhatsNewAnnouncement;
  /** Never opened by this user — flagged so the feed can be scanned at a glance. */
  isUnread?: boolean;
  /** Puts the demo on the left. Alternated down the feed to break the rhythm. */
  isMediaLeading?: boolean;
}

/**
 * One changelog entry: text first, demo second. No card frame and no
 * illustration box — entries are set apart by spacing alone, so what the
 * reader scans is the copy. Unread entries sit on a faint wash, light enough
 * not to read as a card. `id` keeps the entry the target of the older `#<id>` deep links
 * — the router handles the scroll, and the ring highlights the entry the hash
 * points at. CSS `target:` cannot be used here: the App Router navigates with
 * `history.pushState`, which never sets the document's `:target` element.
 */
export const WhatsNewEntryCard = ({
  announcement,
  isMediaLeading = false,
  isUnread = false,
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
        "group relative isolate scroll-mt-24 rounded-2xl py-4",
        // Negative z keeps the stretch background behind copy; absolute ::after
        // would otherwise paint above in-flow children even without z-index.
        isUnread &&
          "after:pointer-events-none after:absolute after:inset-0 after:-z-10 after:w-[calc(100%+2rem)] after:-mx-4 after:rounded-2xl after:bg-muted after:content-['']",
        anchorId === announcement.id && "ring-primary/60 ring-2 ring-offset-4",
      )}
      id={announcement.id}
    >
      {/* Copy and demo side by side, the side alternating down the feed.
          Category and date sit in the copy column, right above the title they
          qualify — never above the demo when it leads. "Mark as read" closes
          that same line, so it stays clear of the video. Reversing with flex
          keeps the copy first in the DOM: the reading order stays
          title-then-demo whatever the visual order. */}
      <div
        className={cn(
          "flex flex-col gap-4 sm:items-start sm:gap-6",
          isMediaLeading ? "sm:flex-row-reverse" : "sm:flex-row",
        )}
      >
        <div className="min-w-0 flex-1">
          <div className="flex min-h-8 flex-wrap items-center gap-2">
            <Badge variant={category.badgeVariant}>{t(category.labelKey)}</Badge>
            <time className="text-muted-foreground text-xs" dateTime={announcement.date}>
              {format.dateTime(parseWhatsNewDate(announcement.date), { dateStyle: "medium" })}
            </time>
            {isUnread && (
              /* `z-10`, not just `relative`: the title's stretch overlay comes
                 later in the DOM and would otherwise paint over this button. */
              <Button
                className="relative z-10 ml-auto"
                onClick={() => markSeen(announcement.id)}
                size="sm"
                variant="ghost"
              >
                <Check className="size-4" />
                {t("markAsRead")}
              </Button>
            )}
          </div>

          <h3 className="mt-2 text-lg font-semibold tracking-tight text-balance sm:text-xl">
            {/* The `after` overlay stretches this link over the whole entry:
                anywhere on the card opens the announcement. The feed carries no
                action of its own — "Try it" lives on the announcement's page,
                once the reader knows what they would be trying. */}
            <Link
              className="focus-visible:ring-ring rounded-sm outline-none after:absolute after:inset-0 after:content-[''] group-hover:underline focus-visible:ring-2"
              href={getWhatsNewDetailHref(announcement.id)}
            >
              {title}
            </Link>
          </h3>

          <p className="text-muted-foreground mt-2 text-sm text-pretty sm:text-base">
            {t(announcement.descriptionKey)}
          </p>
        </div>

        {announcement.media && (
          <WhatsNewEntryThumbnail
            className="w-full sm:w-64 lg:w-80"
            label={title}
            media={announcement.media}
          />
        )}
      </div>
    </article>
  );
};
