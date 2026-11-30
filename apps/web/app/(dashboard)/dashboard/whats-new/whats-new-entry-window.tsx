"use client";

import type { CSSProperties } from "react";

import { DialogIcon } from "@louez/ui";
import { AccentSparklesIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

import { WhatsNewEntryThumbnail } from "@/components/dashboard/whats-new-entry-thumbnail";
import type { WhatsNewAnnouncement } from "@/lib/whats-new.constants";

interface WhatsNewEntryWindowProps {
  announcement: WhatsNewAnnouncement;
  /** Describes the demo for assistive tech — the announcement title. */
  label: string;
  /** Read entries step back: the demo dims, the sky takes a heavier veil. */
  isRead?: boolean;
  /** Sizing of the window (its width in a row, its corners on a phone). */
  className?: string;
}

/** The sky under its own veil, set per state below. */
const SKY_STYLE = { "--sky-veil": "var(--window-veil)" } as CSSProperties;

/**
 * The picture of a card, the same size on every card: the demos' own ratio
 * over the width it is given. An entry with a demo shows it as it is, edge to
 * edge in the window — the recordings carry their own backdrop, so nothing is
 * laid behind them. Only an entry without a demo falls back on the louez.io
 * sky, with its icon on a glass tile, so no card has a hole.
 */
export const WhatsNewEntryWindow = ({
  announcement,
  label,
  isRead = false,
  className,
}: WhatsNewEntryWindowProps) => {
  if (announcement.media) {
    return (
      <div
        className={cn(
          "relative isolate aspect-1734/1080 shrink-0 rounded-[14px] transition-[opacity,filter] duration-200",
          // Read: the demo steps back, and comes forward again under the pointer.
          isRead &&
            "opacity-85 saturate-[.75] group-hover:opacity-100 group-hover:saturate-100 dark:opacity-75",
          className,
        )}
      >
        <WhatsNewEntryThumbnail
          // The frame takes the window's corners; a video's frame sits in a
          // button, which passes them on.
          className="size-full rounded-[inherit] *:rounded-[inherit] dark:[&_video]:brightness-[0.9]"
          label={label}
          media={announcement.media}
        />
      </div>
    );
  }

  const Icon = announcement.icon ?? AccentSparklesIcon;

  return (
    <div
      className={cn(
        "sky sky-blue relative isolate flex aspect-1734/1080 shrink-0 items-center justify-center overflow-hidden rounded-[14px] p-2 transition-[--window-veil] sm:p-3",
        isRead
          ? "[--window-veil:oklch(1_0_0/38%)] dark:[--window-veil:oklch(0.19_0.08_268/82%)]"
          : "[--window-veil:oklch(1_0_0/14%)] dark:[--window-veil:oklch(0.19_0.08_268/70%)]",
        className,
      )}
      data-sky="blue"
      style={SKY_STYLE}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 z-10 rounded-[inherit] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.4)] dark:shadow-[inset_0_0_0_1px_rgb(255_255_255/0.12)]"
      />
      <DialogIcon
        // On the night sky the tile's own frost and ink are too faint: a
        // brighter pane and the lighter ink keep the icon legible.
        className="dark:text-primary-ink mb-0 size-14 rounded-2xl dark:bg-white/16! [&_svg]:size-6"
      >
        <Icon />
      </DialogIcon>
    </div>
  );
};
