"use client";

import { ArrowRight } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import { Button } from "@louez/ui";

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
 * owner knows where to look, the next day that has some: a button, like the
 * requests card's, that opens it right here, in the card.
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
      illustration="day"
      title={title ?? t("today.otherDay.emptyTitle")}
      description={nextActivity ? undefined : noneText}
      action={
        nextActivity ? (
          // Never wider than the card: on a narrow phone the date gives way
          // before the pill's round ends get cut off.
          <Button
            variant="outline"
            touch
            className="max-w-full"
            onClick={() => onGoToDay(nextActivity.date)}
          >
            <span className="min-w-0 truncate">
              {t("today.quiet.nextLine", {
                date: format.dateTime(nextActivity.date, {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                  timeZone,
                }),
              })}
            </span>
            <ArrowRight />
          </Button>
        ) : undefined
      }
    />
  );
};
