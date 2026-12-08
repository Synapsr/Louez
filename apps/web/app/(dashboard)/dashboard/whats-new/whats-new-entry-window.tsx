"use client";

import { DialogIcon } from "@louez/ui";
import { AccentSparklesIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

import { WhatsNewEntryThumbnail } from "@/components/dashboard/whats-new-entry-thumbnail";
import type { WhatsNewAnnouncement } from "@/lib/whats-new.constants";

interface WhatsNewEntryWindowProps {
  announcement: WhatsNewAnnouncement;
  /** Describes the demo for assistive tech — the announcement title. */
  label: string;
  /** Sizing of the window (its width in a row, its corners on a phone). */
  className?: string;
}

/**
 * The picture of a card, the same size on every card: the demos' own ratio
 * over the width it is given. An entry with a demo shows it as it is, edge to
 * edge in the window — the recordings carry their own backdrop, so nothing is
 * laid behind them. Only an entry without a demo falls back on a stone
 * window with its icon on the white key, so no card has a hole. Stone, not a
 * Lumière: the feed holds many cards and the lead already has the page's one.
 */
export const WhatsNewEntryWindow = ({
  announcement,
  label,
  className,
}: WhatsNewEntryWindowProps) => {
  if (announcement.media) {
    return (
      <div
        className={cn(
          "relative isolate aspect-1734/1080 shrink-0 rounded-[8px]",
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
        "bg-well relative isolate flex aspect-1734/1080 shrink-0 items-center justify-center overflow-hidden rounded-[8px] p-2 sm:p-3",
        className,
      )}
    >
      <DialogIcon className="mb-0 size-14 [&_svg]:size-6">
        <Icon />
      </DialogIcon>
    </div>
  );
};
