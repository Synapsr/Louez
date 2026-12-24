"use client";

import { RefreshCw } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import { Button, Skeleton } from "@louez/ui";
import { addStoreDays, toStoreDate } from "@louez/utils";

import { useStore } from "@/contexts/store-context";
import { buildDayAgenda } from "@/lib/dashboard/util.day-agenda";
import { getCalendarDayHref } from "@/lib/dashboard/util.home-links";
import { resolveStoreTimezone } from "@/lib/dashboard/util.store-day";
import { findNextActivity, splitDay } from "@/lib/dashboard/util.week-agenda";

import { DayAgenda } from "./day-agenda";
import { HomeScrollZone } from "./home-scroll-zone";
import type { HomeNextActivity } from "./home-types";
import { NothingPlanned } from "./nothing-planned";
import { NEXT_ACTIVITY_HORIZON_DAYS, type WeekReservation } from "./util.week-reservations";

const SKELETON_ROWS = 3;

interface OtherDayProps {
  /** The picked day, at the store's midnight. */
  date: Date;
  /** The reservations of the week the day belongs to. */
  reservations: WeekReservation[];
  isLoading: boolean;
  isError: boolean;
  /** Reads the day's reservations again after a failure. */
  onRetry: () => void;
  isRetrying: boolean;
  now: Date;
  /** The page's next activity after today: beyond what is loaded here, the best known. */
  knownNextActivity: HomeNextActivity | null;
  onGoToDay: (date: Date) => void;
  /** The store has several places: each row says where it happens. */
  showPlaces: boolean;
}

/**
 * A day other than today, picked in the week calendar: its hand-overs and
 * returns in the same list as today's — "now" only shows where it falls —
 * or that nothing is planned, with the next day that has something.
 */
export const OtherDay = ({
  date,
  reservations,
  isLoading,
  isError,
  onRetry,
  isRetrying,
  now,
  knownNextActivity,
  onGoToDay,
  showPlaces,
}: OtherDayProps) => {
  const t = useTranslations("dashboard.home.today.otherDay");
  const tErrors = useTranslations("errors");
  const format = useFormatter();
  const timeZone = resolveStoreTimezone(useStore().timezone);
  const calendarHref = getCalendarDayHref(date, timeZone);

  if (isLoading) {
    return (
      <div aria-busy className="flex flex-col gap-m">
        {Array.from({ length: SKELETON_ROWS }, (_, index) => (
          <Skeleton key={index} className="h-12 w-full corner-m" />
        ))}
      </div>
    );
  }

  if (isError) {
    return (
      <div role="alert" className="flex flex-col items-center gap-l py-xxl text-center">
        <p className="text-muted-foreground text-body-m">{t("error")}</p>
        <Button variant="outline" size="sm" isPending={isRetrying} onClick={onRetry}>
          <RefreshCw />
          {tErrors("tryAgain")}
        </Button>
      </div>
    );
  }

  const split = splitDay(reservations, toStoreDate(date, timeZone), timeZone);
  const agenda = buildDayAgenda({ ...split, now });

  if (agenda.entries.length === 0) {
    const dayKey = toStoreDate(date, timeZone);
    const horizonKey = toStoreDate(
      addStoreDays(date, NEXT_ACTIVITY_HORIZON_DAYS, timeZone),
      timeZone,
    );
    // Within the loaded weeks, the answer is exact; past them, the page's own
    // next activity still holds if it falls after this day.
    const nextActivity =
      findNextActivity(reservations, dayKey, horizonKey, timeZone) ??
      (knownNextActivity && toStoreDate(knownNextActivity.date, timeZone) > horizonKey
        ? knownNextActivity
        : null);
    return (
      <HomeScrollZone
        label={format.dateTime(date, { weekday: "long", day: "numeric", month: "long", timeZone })}
      >
        <div className="flex min-h-full flex-col justify-center">
          <NothingPlanned
            nextActivity={nextActivity}
            noneText={t("noneSoon", { weeks: NEXT_ACTIVITY_HORIZON_DAYS / 7 })}
            onGoToDay={onGoToDay}
          />
        </div>
      </HomeScrollZone>
    );
  }

  return (
    <HomeScrollZone
      label={format.dateTime(date, { weekday: "long", day: "numeric", month: "long", timeZone })}
    >
      <DayAgenda
        agenda={agenda}
        total={agenda.entries.length}
        calendarHref={calendarHref}
        now={now}
        showPlaces={showPlaces}
      />
    </HomeScrollZone>
  );
};
