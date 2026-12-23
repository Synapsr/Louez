"use client";

import { useState } from "react";

import { useQueries } from "@tanstack/react-query";

import { differenceInCalendarDays } from "date-fns";
import { toZonedTime } from "date-fns-tz";

import Link from "next/link";

import { ArrowDownRight, ArrowUpRight, CalendarDays, Undo2 } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import { Badge, Button } from "@louez/ui";
import { cn, toCalendarDay } from "@louez/utils";

import { DashboardSectionCard } from "@/components/dashboard/shared/dashboard-section-card";
import { useStore } from "@/contexts/store-context";
import { buildDayAgenda } from "@/lib/dashboard/util.day-agenda";
import { getCalendarDayHref } from "@/lib/dashboard/util.home-links";
import { getOverdueSummary } from "@/lib/dashboard/util.overdue-summary";
import { addStoreDays, resolveStoreTimezone, storeDayKey } from "@/lib/dashboard/util.store-day";
import { splitDay } from "@/lib/dashboard/util.week-agenda";
import { reservationCalendarQueries } from "@/lib/queries/reservation-calendar.queries";

import { DayAgenda } from "./day-agenda";
import { HomeEmptyState } from "./home-empty-state";
import { HomeScrollZone } from "./home-scroll-zone";
import type {
  HomeCalendarDay,
  HomeNextActivity,
  HomeReservation,
  OverdueHomeReservation,
  StoreMetrics,
  StoreState,
} from "./home-types";
import { HomeWeekCalendar } from "./home-week-calendar";
import { OverdueCompact } from "./overdue-compact";
import { NothingPlanned } from "./nothing-planned";
import { OtherDay } from "./other-day";
import {
  NEXT_ACTIVITY_HORIZON_DAYS,
  toWeekReservations,
  WEEK_DAYS,
} from "./util.week-reservations";

/** Prod's « Voir tout » of today's departures and returns: the list, filtered. */
const TODAY_DEPARTURES_HREF =
  "/dashboard/reservations?period=today&operation=departure&status=confirmed&source=home_departure";
const TODAY_RETURNS_HREF =
  "/dashboard/reservations?period=today&operation=return&status=ongoing&source=home_return";

interface TodayCardProps {
  storeState: StoreState;
  metrics: StoreMetrics;
  departures: HomeReservation[];
  returns: HomeReservation[];
  /** A hand-over or a return was recorded today: an empty agenda is a day done. */
  hasHandledToday: boolean;
  /** The oldest of what previous days left behind, per kind. */
  overdue: OverdueHomeReservation[];
  /** Today and the six days after it, always seven days. */
  week: HomeCalendarDay[];
  /** For a day with nothing planned: the next one that has something. */
  nextActivity: HomeNextActivity | null;
  /** Server-side start of the store's today, for the card's date. */
  today: Date;
  /** Server-side "now", so times and the agenda's "now" match the markup. */
  now: Date;
  /** The store has several places: each agenda row says where it happens. */
  showPlaces: boolean;
  /** The store marks reservations prepared: today's departures say which are. */
  showPreparation: boolean;
  className?: string;
}

/**
 * Today's work, in one shape for every state: the week calendar on top,
 * always; what previous days left to settle; then the day's agenda — or, when
 * there is nothing, the home's empty state with what to do or what comes
 * next. A new store reads the same card, just empty.
 *
 * The calendar moves a week at a time and any day can be picked: the card
 * then reads that day — its agenda, or that nothing is planned — until the
 * owner comes back to today; what is left to settle stays in view all along, in one line.
 * Other days load from the reservations calendar's
 * own queries, only once asked for.
 */
export const TodayCard = ({
  storeState,
  metrics,
  departures,
  returns,
  hasHandledToday,
  overdue,
  week,
  nextActivity,
  today,
  now,
  showPlaces,
  showPreparation,
  className,
}: TodayCardProps) => {
  const t = useTranslations("dashboard.home");
  const format = useFormatter();
  const { timezone } = useStore();
  const timeZone = resolveStoreTimezone(timezone);
  const isNew = storeState === "virgin" || storeState === "building";

  const todayKey = storeDayKey(today, timeZone);
  const [weekOffset, setWeekOffset] = useState(0);
  const [selectedDate, setSelectedDate] = useState(today);
  // The week's previews need its reservations: loaded once the pointer comes.
  const [wantsPreview, setWantsPreview] = useState(false);
  const selectedKey = storeDayKey(selectedDate, timeZone);
  const isOtherDay = selectedKey !== todayKey;
  const weekStart = addStoreDays(today, weekOffset * WEEK_DAYS, timeZone);
  // Other weeks, and this one's previews, read the reservations calendar's own
  // 28-day chunks — sharing their cache — only once the owner reaches for them.
  const weekQueries = useQueries({
    queries: reservationCalendarQueries
      .forWindow(
        toCalendarDay(weekStart, timeZone),
        WEEK_DAYS + NEXT_ACTIVITY_HORIZON_DAYS,
        timeZone,
      )
      .map((query) => ({ ...query, enabled: weekOffset !== 0 || isOtherDay || wantsPreview })),
  });
  const otherWeek = {
    reservations: toWeekReservations(weekQueries.map((query) => query.data)),
    isLoading: weekQueries.some((query) => query.isLoading),
    isError: weekQueries.some((query) => query.isError),
    isRetrying: weekQueries.some((query) => query.isError && query.isFetching),
    // Reads again only the chunks that failed.
    retry: () => {
      for (const query of weekQueries) if (query.isError) void query.refetch();
    },
  };

  // This week's counts come with the page; another week's from its reservations.
  const days =
    weekOffset === 0
      ? week
      : Array.from({ length: WEEK_DAYS }, (_, index) => {
          const date = addStoreDays(weekStart, index, timeZone);
          const split = splitDay(otherWeek.reservations, storeDayKey(date, timeZone), timeZone);
          return { date, departures: split.departures.length, returns: split.returns.length };
        });

  const getAgenda = (date: Date) => {
    const key = storeDayKey(date, timeZone);
    if (key === todayKey) return agenda;
    if (otherWeek.isLoading || otherWeek.isError) return null;
    return buildDayAgenda({ ...splitDay(otherWeek.reservations, key, timeZone), now });
  };

  const goToWeek = (offset: number) => {
    setWeekOffset(offset);
    // Back on this week, today; elsewhere, the week's first day.
    setSelectedDate(offset === 0 ? today : addStoreDays(today, offset * WEEK_DAYS, timeZone));
  };
  const backToToday = () => goToWeek(0);
  // Any day, however far: its week comes into view and the day is picked.
  const goToDay = (date: Date) => {
    const offset = differenceInCalendarDays(
      toZonedTime(date, timeZone),
      toZonedTime(today, timeZone),
    );
    setWeekOffset(Math.floor(offset / WEEK_DAYS));
    setSelectedDate(addStoreDays(date, 0, timeZone));
  };

  const agenda = buildDayAgenda({ departures, returns, now });
  const hasOperations = agenda.entries.length > 0;
  const overdueSummary = getOverdueSummary({
    rows: overdue,
    overdueReturns: metrics.overdueReturns,
    overdueDepartures: metrics.overdueDepartures,
  });

  // The full calendar, open on the day being read.
  const calendarLink = (
    <Button
      size="sm"
      variant="outline"
      render={<Link href={getCalendarDayHref(selectedDate, timeZone)} />}
      aria-label={t("today.otherDay.openCalendar")}
      title={t("today.otherDay.openCalendar")}
    >
      <CalendarDays />
      {/* On a phone, its icon alone, as the home's other header buttons. */}
      <span className="max-sm:sr-only">{t("today.calendar")}</span>
    </Button>
  );

  const counts = (
    <span className="flex flex-wrap items-center justify-end gap-s">
      {/* The late ones are counted once, in their own block below. */}
      {hasOperations ? (
        <>
          {/* Each count opens the list filtered on today's departures or
              returns, as prod's « Voir tout » did. */}
          <Badge
            variant="secondary"
            className="hover:bg-accent transition-colors"
            data-home-today-link="departures"
            render={<Link href={TODAY_DEPARTURES_HREF} />}
          >
            <ArrowUpRight className="size-3" strokeWidth={3} />
            {t("today.departures", { count: metrics.todaysDepartures })}
          </Badge>
          <Badge
            variant="secondary"
            className="hover:bg-accent transition-colors"
            data-home-today-link="returns"
            render={<Link href={TODAY_RETURNS_HREF} />}
          >
            <ArrowDownRight className="size-3" strokeWidth={3} />
            {t("today.returns", { count: metrics.todaysReturns })}
          </Badge>
        </>
      ) : null}
      {calendarLink}
    </span>
  );

  const empty = (() => {
    if (isNew) {
      return (
        <HomeEmptyState
          illustration="day"
          title={t("today.emptyTitle")}
          description={t("today.emptyText")}
        />
      );
    }
    return (
      <NothingPlanned
        // Everything of the day recorded, nothing late: said as done, not as empty.
        title={
          hasHandledToday && overdueSummary.total === 0 ? t("today.agenda.allDone") : undefined
        }
        nextActivity={nextActivity}
        noneText={t("today.quiet.none")}
        onGoToDay={goToDay}
      />
    );
  })();

  // One line, today as on any other day: seen, without taking the agenda's room.
  const toSettle =
    overdueSummary.total > 0 ? (
      <OverdueCompact summary={overdueSummary} rows={overdue} now={now} />
    ) : null;

  const calendar = (
    <HomeWeekCalendar
      days={days}
      todayKey={todayKey}
      selectedKey={selectedKey}
      onSelect={setSelectedDate}
      onPrevious={() => goToWeek(weekOffset - 1)}
      onNext={() => goToWeek(weekOffset + 1)}
      isLoading={weekOffset !== 0 && otherWeek.isLoading}
      getAgenda={getAgenda}
      onPreview={() => setWantsPreview(true)}
    />
  );

  if (isOtherDay) {
    return (
      <DashboardSectionCard
        density="compact"
        title={format.dateTime(selectedDate, {
          weekday: "long",
          day: "numeric",
          month: "long",
          timeZone,
        })}
        action={
          <span className="flex items-center gap-s">
            {/* Where today's header shows its counts, a tinted pill of the same
                family: the header keeps its shape from one day to the next and
                the way back reads at a glance. On a phone the pill keeps its
                icon, its name for touch and screen readers. */}
            <Button
              size="xs"
              variant="secondary"
              onClick={backToToday}
              aria-label={t("today.otherDay.backToToday")}
              title={t("today.otherDay.backToToday")}
              className={cn("h-7", "corner-full px-l", "font-heavy", "max-sm:w-7 max-sm:px-zero")}
            >
              <Undo2 className="size-3.5" strokeWidth={2.5} />
              <span className="max-sm:sr-only">{t("today.otherDay.backToToday")}</span>
            </Button>
            {calendarLink}
          </span>
        }
        className={cn(
          "@min-[55rem]/home:min-h-0 [&_[data-slot=card-title]]:first-letter:uppercase",
          className,
        )}
        contentClassName="flex min-h-0 flex-col gap-4"
      >
        {calendar}
        {/* Late hand-overs and returns stay in sight whatever the day being read. */}
        {toSettle}
        <OtherDay
          date={selectedDate}
          reservations={otherWeek.reservations}
          isLoading={otherWeek.isLoading}
          isError={otherWeek.isError}
          isRetrying={otherWeek.isRetrying}
          onRetry={otherWeek.retry}
          now={now}
          knownNextActivity={nextActivity}
          onGoToDay={goToDay}
          showPlaces={showPlaces}
        />
      </DashboardSectionCard>
    );
  }

  return (
    <DashboardSectionCard
      density="compact"
      title={t("today.title")}
      action={counts}
      className={cn("@min-[55rem]/home:min-h-0", className)}
      contentClassName="flex min-h-0 flex-col gap-4"
    >
      {calendar}
      {toSettle}
      {hasOperations ? (
        <HomeScrollZone label={t("today.title")}>
          <DayAgenda
            agenda={agenda}
            total={metrics.todaysDepartures + metrics.todaysReturns}
            now={now}
            isToday
            showPlaces={showPlaces}
            showPreparation={showPreparation}
          />
        </HomeScrollZone>
      ) : (
        // Centred in its room, and scrolled like a list when the room is short.
        <HomeScrollZone label={t("today.title")}>
          <div className="flex min-h-full flex-col justify-center">{empty}</div>
        </HomeScrollZone>
      )}
    </DashboardSectionCard>
  );
};
