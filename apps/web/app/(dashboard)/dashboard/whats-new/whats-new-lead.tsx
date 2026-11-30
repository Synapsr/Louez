"use client";

import type { CSSProperties } from "react";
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

interface WhatsNewLeadProps {
  announcement: WhatsNewAnnouncement;
  /** Never opened by this user — a dot before the date says so. */
  isUnread?: boolean;
}

/** The sky under its own veil: light by day, the night blue in dark mode. */
const SKY_STYLE = { "--sky-veil": "var(--window-veil)" } as CSSProperties;

/**
 * The entry that opens the changelog, wide: its demo framed on the louez.io
 * sky (as louez.io frames its screenshots), its words in full beside it. The
 * feed below leaves it out, so it never shows twice. An entry without a demo
 * shows its icon on a glass tile in the same window — only when no entry of
 * the current filter has one.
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
        "group bg-card border-border/70 shadow-card hover:shadow-raised relative isolate grid min-w-0 scroll-mt-24 grid-cols-1 gap-2 overflow-hidden rounded-[22px] border p-2 transition-shadow duration-200 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]",
        anchorId === announcement.id && "ring-primary/60 ring-2 ring-offset-4",
      )}
      id={announcement.id}
    >
      <div
        className="sky sky-blue sky-drift relative isolate flex min-h-44 items-center justify-center overflow-hidden rounded-[16px] p-4 [--window-veil:oklch(1_0_0/14%)] sm:p-7 dark:[--window-veil:oklch(0.19_0.08_268/70%)]"
        data-sky="blue"
        style={SKY_STYLE}
      >
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 z-10 rounded-[16px] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.4)] dark:shadow-[inset_0_0_0_1px_rgb(255_255_255/0.12)]"
        />
        {announcement.media ? (
          <WhatsNewEntryThumbnail
            className="w-full shadow-[0_18px_40px_-18px_rgb(20_40_100/0.45)] dark:[&_video]:brightness-[0.9]"
            label={title}
            media={announcement.media}
          />
        ) : (
          <DialogIcon className="mb-0">
            <Icon />
          </DialogIcon>
        )}
      </div>

      <div className="flex min-w-0 flex-col justify-center gap-2 px-3 pt-2 pb-4 sm:px-6 sm:py-6">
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
          <span className="text-muted-foreground/70 inline-flex h-7 items-center gap-1.5 self-start text-xs font-medium">
            <Check aria-hidden className="size-3.5" />
            {t("read")}
          </span>
        )}
      </div>
    </article>
  );
};
