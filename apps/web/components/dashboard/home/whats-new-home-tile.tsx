"use client";

import Link from "next/link";

import { useFormatter, useTranslations } from "next-intl";

import { Button } from "@louez/ui";
import { AccentSparklesIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

import { cielOfAnnouncement } from "@/app/(dashboard)/dashboard/whats-new/whats-new-entry-window";
import {
  WHATS_NEW_ANNOUNCEMENTS,
  WHATS_NEW_CATEGORIES,
  getWhatsNewDetailHref,
  parseWhatsNewDate,
  type WhatsNewAnnouncement,
} from "@/lib/whats-new.constants";

import { HomeOfferStillSky, HomeOfferTile } from "./home-offer-tile";

/**
 * The latest announcement's window: its demo's still when it has one, else
 * its icon on the white key over its own changelog sky.
 */
const WhatsNewVignette = ({ announcement }: { announcement: WhatsNewAnnouncement }) => {
  const { media } = announcement;
  const still = media?.posterSrc ?? (media?.type === "image" ? media.src : null);
  if (still) {
    return (
      <span
        aria-hidden
        className="absolute inset-0 bg-cover bg-center"
        // The still is data, one per announcement: no class can name it.
        style={{ backgroundImage: `url(${still})` }}
      />
    );
  }
  const Icon = announcement.icon ?? AccentSparklesIcon;
  return (
    <span
      aria-hidden
      className="bg-card text-foreground shadow-key absolute top-1/2 left-1/2 flex size-14 -translate-1/2 items-center justify-center corner-xl [&_svg]:size-6"
    >
      <Icon />
    </span>
  );
};

/**
 * The other half of the offers' row when the home shows a single next step
 * card, from a wide screen: the latest "Nouveautés" entry in the same card
 * shape — its sky held still (the card beside it keeps the one live sky),
 * its category and date, its title, its line and a quiet "Voir" opening the
 * entry's own page. The announcements are a constant of the app
 * (lib/whats-new.constants.ts): nothing to load. Without one, a quiet empty
 * slot keeps the row's halves.
 */
export const WhatsNewHomeTile = ({
  latest = WHATS_NEW_ANNOUNCEMENTS[0] ?? null,
  className,
}: {
  /** The entry to show: the latest by default; null shows the empty slot (design system). */
  latest?: WhatsNewAnnouncement | null;
  className?: string;
}) => {
  const t = useTranslations("dashboard.whatsNew");
  const tCommon = useTranslations("common");
  const format = useFormatter();

  if (!latest) {
    return (
      <div aria-hidden className={cn("border-border corner-xl border border-dashed", className)} />
    );
  }

  return (
    <HomeOfferStillSky>
      <HomeOfferTile
        tone="louez"
        ciel={cielOfAnnouncement(latest.id)}
        vignette={<WhatsNewVignette announcement={latest} />}
        eyebrow={
          <>
            {t(WHATS_NEW_CATEGORIES[latest.category].labelKey)} ·{" "}
            <time dateTime={latest.date}>
              {format.dateTime(parseWhatsNewDate(latest.date), { day: "numeric", month: "long" })}
            </time>
          </>
        }
        title={t(latest.titleKey)}
        text={<span className="line-clamp-2">{t(latest.descriptionKey)}</span>}
        actions={
          <Button
            size="sm"
            variant="outline"
            render={<Link href={getWhatsNewDetailHref(latest.id)} />}
          >
            {tCommon("view")}
          </Button>
        }
        className={className}
      />
    </HomeOfferStillSky>
  );
};
