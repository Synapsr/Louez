"use client";

import { Fragment } from "react";

import { Check } from "lucide-react";
import { useTranslations } from "next-intl";

import { cn } from "@louez/utils";

import { useStore } from "@/contexts/store-context";
import type { DayAgenda as DayAgendaData } from "@/lib/dashboard/util.day-agenda";
import { TODAY_CALENDAR_HREF } from "@/lib/dashboard/util.home-links";
import { resolveStoreTimezone } from "@/lib/dashboard/util.store-day";

import { AgendaListItem } from "./agenda-list-item";
import { HomeListMore } from "./home-list-more";
import type { HomeReservation } from "./home-types";

/** Rows shown while the cards are stacked; side by side, the card scrolls. */
const STACKED_ROWS = 8;

interface DayAgendaProps {
  agenda: DayAgendaData<HomeReservation>;
  /** Every hand-over and return of the day, loaded or not. */
  total: number;
  /** Where "see all" leads: the calendar on that day. Today's by default. */
  calendarHref?: string;
  now: Date;
  /** Today's agenda can be finished; another day's is only read. */
  isToday?: boolean;
  /** The store has several places: each row says where it happens. */
  showPlaces?: boolean;
  /** The store marks reservations prepared: each departure says whether it is. */
  showPreparation?: boolean;
}

/**
 * A day's hand-overs and returns in one list, in time order, with a line
 * where "now" falls: what is done or late above it, what comes next below.
 */
export const DayAgenda = ({
  agenda,
  total,
  calendarHref = TODAY_CALENDAR_HREF,
  now,
  isToday = false,
  showPlaces = false,
  showPreparation = false,
}: DayAgendaProps) => {
  const t = useTranslations("dashboard.home");
  const timeZone = resolveStoreTimezone(useStore().timezone);
  const { entries, nowIndex } = agenda;
  const showNow = nowIndex > 0 && nowIndex < entries.length;
  // Everything behind "now", nothing late, nothing more to load: the day is done.
  const isDayDone =
    isToday &&
    entries.length > 0 &&
    nowIndex >= entries.length &&
    total <= entries.length &&
    entries.every((entry) => !entry.reservation.isOverdue);

  return (
    <div className="flex flex-col">
      <div className="-mx-m space-y-xxs">
        {entries.map((entry, index) => (
          <Fragment key={`${entry.kind}-${entry.reservation.id}`}>
            {showNow && index === nowIndex && (
              <div
                className={cn(
                  "flex items-center gap-m",
                  "px-m py-xs",
                  "text-body-s font-heavy tracking-wider uppercase",
                  "text-destructive",
                  index >= STACKED_ROWS && "@max-[55rem]/home:hidden",
                )}
              >
                <span aria-hidden className="bg-destructive size-1.5 corner-full" />
                {t("today.agenda.now")}
                <span aria-hidden className="bg-destructive/50 h-px flex-1" />
              </div>
            )}
            <AgendaListItem
              entry={entry}
              timeZone={timeZone}
              thread={
                entries.length === 1
                  ? "only"
                  : index === 0
                    ? "first"
                    : index === entries.length - 1
                      ? "last"
                      : "middle"
              }
              isDone={index < nowIndex && !entry.reservation.isOverdue}
              now={now}
              showPlaces={showPlaces}
              showPreparation={showPreparation}
              className={cn(index >= STACKED_ROWS && "@max-[55rem]/home:hidden")}
            />
          </Fragment>
        ))}
      </div>
      {isDayDone && (
        <p
          className={cn(
            "flex items-center gap-m",
            "px-zero pt-l",
            "text-body-m font-heavy",
            "text-reservation-confirmed-text",
          )}
        >
          <span
            aria-hidden
            className="bg-success/12 flex size-6 items-center justify-center corner-full"
          >
            <Check className="size-3.5" strokeWidth={3} />
          </span>
          {t("today.agenda.allDone")}
        </p>
      )}
      <HomeListMore
        href={calendarHref}
        count={total - STACKED_ROWS}
        className="-mx-m @min-[55rem]/home:hidden"
      />
      <HomeListMore
        href={calendarHref}
        count={total - entries.length}
        className="-mx-m @max-[55rem]/home:hidden"
      />
    </div>
  );
};
