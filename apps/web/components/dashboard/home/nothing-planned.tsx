"use client";

import { ArrowRight } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import { HomeGlassIcon } from "@louez/ui/icons/glass";

import { useStore } from "@/contexts/store-context";
import { resolveStoreTimezone } from "@/lib/dashboard/util.store-day";

import { HomeEmptyState } from "./home-empty-state";
import type { HomeNextActivity } from "./home-types";

interface NothingPlannedProps {
  /** Replaces "nothing planned", e.g. for a day whose work is all done. */
  title?: string;
  /** The first day after this one with something on it, if any is known. */
  nextActivity: HomeNextActivity | null;
  /** Said when no next day is known. */
  noneText: string;
  /** Opens the next day in the card itself. */
  onGoToDay: (date: Date) => void;
}

/**
 * A day with no hand-over and no return — today or any other — and, so the
 * owner knows where to look, the next day that has some: a click opens it
 * right here, in the card.
 */
export const NothingPlanned = ({
  title,
  nextActivity,
  noneText,
  onGoToDay,
}: NothingPlannedProps) => {
  const t = useTranslations("dashboard.home");
  const format = useFormatter();
  const timeZone = resolveStoreTimezone(useStore().timezone);

  return (
    <HomeEmptyState
      icon={HomeGlassIcon}
      title={title ?? t("today.otherDay.emptyTitle")}
      description={
        nextActivity ? (
          <button
            type="button"
            onClick={() => onGoToDay(nextActivity.date)}
            className="text-primary-ink focus-visible:ring-ring inline-flex items-center gap-1 rounded-sm font-semibold hover:underline focus-visible:ring-2 focus-visible:outline-none"
          >
            {t("today.quiet.nextLine", {
              date: format.dateTime(nextActivity.date, {
                weekday: "long",
                day: "numeric",
                month: "long",
                timeZone,
              }),
            })}
            <ArrowRight className="size-3.5" />
          </button>
        ) : (
          noneText
        )
      }
    />
  );
};
