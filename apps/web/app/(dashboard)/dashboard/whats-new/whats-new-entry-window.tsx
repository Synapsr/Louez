"use client";

import { DialogIcon } from "@louez/ui";
import { AccentSparklesIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

import { WhatsNewEntryThumbnail } from "@/components/dashboard/whats-new-entry-thumbnail";
import { CIEL_SKY_CLASS } from "@/components/shared/ciel";
import type { Ciel } from "@/lib/matieres/ciels";
import { WHATS_NEW_ANNOUNCEMENTS, type WhatsNewAnnouncement } from "@/lib/whats-new.constants";

interface WhatsNewEntryWindowProps {
  announcement: WhatsNewAnnouncement;
  /** Describes the demo for assistive tech — the announcement title. */
  label: string;
  /** Sizing of the window (its width in a row, its corners on a phone). */
  className?: string;
}

/**
 * Twelve of the thirteen Matière Ciels (globals.css `sky-ciel-*`, Braise left
 * out here), ordered so that two neighbours never look alike: a dark sky
 * follows a pale one, a warm one a cool one.
 */
const WHATS_NEW_LIGHTS = [
  "mousse",
  "prune",
  "bleu",
  "ambre",
  "ardoise",
  "jade",
  "grenat",
  "lagon",
  "violet",
  "outremer",
  "corail",
  "terreCuite",
] as const satisfies readonly Ciel[];

/**
 * An entry's own sky: picked by its place in the changelog, so it keeps
 * the same sky whatever the filter, and two entries in a row never share one.
 */
export const cielOfAnnouncement = (announcementId: string): Ciel => {
  const position = WHATS_NEW_ANNOUNCEMENTS.findIndex(({ id }) => id === announcementId);
  return WHATS_NEW_LIGHTS[Math.max(position, 0) % WHATS_NEW_LIGHTS.length];
};

/**
 * The picture of a card, the same size on every card: the demos' own ratio
 * over the width it is given. An entry with a demo shows it as it is, edge to
 * edge in the window — the recordings carry their own backdrop, so nothing is
 * laid behind them. An entry without a demo gets its own ciel, one per
 * card, with its icon on the white key: the changelog is the one page where
 * the Matière Ciels line up side by side.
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
          "relative isolate aspect-1734/1080 shrink-0 corner-m",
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
        "sky relative isolate flex aspect-1734/1080 shrink-0 items-center justify-center overflow-hidden",
        "corner-m p-m",
        "sm:p-l",
        CIEL_SKY_CLASS[cielOfAnnouncement(announcement.id)],
        className,
      )}
    >
      <DialogIcon className="mb-zero size-14 [&_svg]:size-6">
        <Icon />
      </DialogIcon>
    </div>
  );
};
