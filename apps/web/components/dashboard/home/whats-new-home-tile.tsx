"use client";

import Link from "next/link";

import { useFormatter, useTranslations } from "next-intl";

import { Button } from "@louez/ui";
import { AccentSparklesIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

import { Ciel } from "@/components/shared/ciel";
import { cielOfAnnouncement } from "@/app/(dashboard)/dashboard/whats-new/whats-new-entry-window";
import {
  WHATS_NEW_ANNOUNCEMENTS,
  WHATS_NEW_CATEGORIES,
  getWhatsNewDetailHref,
  parseWhatsNewDate,
  type WhatsNewAnnouncement,
} from "@/lib/whats-new.constants";

/**
 * The other half of the offers' row when the home shows a single next step
 * card, from a wide screen: the latest "Nouveautés" entry, told apart from the
 * offers at a glance. Not a white card with a window like them: the whole card
 * is the entry's sky (held still, the card beside it keeps the one live sky),
 * or its demo's still, under a veil that keeps the white words readable; a
 * glass "Nouveauté" pill with its date, the title, one line and a white "Voir"
 * opening the entry's own page; its icon on the white key at the far end. The
 * announcements are a constant of the app (lib/whats-new.constants.ts):
 * nothing to load. Without one, a quiet empty slot keeps the row's halves.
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

  const { media } = latest;
  const still = media?.posterSrc ?? (media?.type === "image" ? media.src : null);
  const Icon = latest.icon ?? AccentSparklesIcon;

  return (
    <Ciel
      name={cielOfAnnouncement(latest.id)}
      // Measured for the white words at the sky's lightest pixel, by day and by night.
      veil="oklch(0.2 0.02 260 / 50%)"
      className={cn(
        "fade-in slide-in-from-top-1 shadow-card flex min-w-0 items-center gap-xl corner-xl p-xl text-white animate-in duration-300 motion-reduce:animate-none",
        className,
      )}
    >
      {still && (
        // Under the veil and the grain (both -1). The still is data, one per
        // announcement: no class can name it.
        <span
          aria-hidden
          className="absolute inset-0 -z-2 bg-cover bg-center"
          style={{ backgroundImage: `url(${still})` }}
        />
      )}
      <div className="flex min-w-0 flex-1 flex-col self-stretch">
        <p className="flex w-fit items-center gap-xs corner-full bg-white/15 px-m py-xxs text-body-s font-medium ring-1 ring-white/25 backdrop-blur-sm ring-inset">
          <AccentSparklesIcon aria-hidden className="size-3.5" />
          {t(WHATS_NEW_CATEGORIES[latest.category].labelKey)} ·{" "}
          <time dateTime={latest.date}>
            {format.dateTime(parseWhatsNewDate(latest.date), {
              day: "numeric",
              month: "long",
              timeZone: "UTC",
            })}
          </time>
        </p>
        <p className="mt-l text-body-xl font-medium text-pretty">{t(latest.titleKey)}</p>
        <p className="mt-xs line-clamp-2 text-body-m text-pretty text-white/80">
          {t(latest.descriptionKey)}
        </p>
        <div className="mt-auto pt-l">
          <Button
            size="sm"
            className="bg-white! text-black! shadow-none! hover:bg-white/90!"
            render={<Link href={getWhatsNewDetailHref(latest.id)} />}
          >
            {tCommon("view")}
          </Button>
        </div>
      </div>
      {!still && (
        <span
          aria-hidden
          className="bg-card text-foreground shadow-key hidden size-16 shrink-0 items-center justify-center corner-xl sm:flex [&_svg]:size-7"
        >
          <Icon />
        </span>
      )}
    </Ciel>
  );
};
