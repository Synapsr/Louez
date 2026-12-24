"use client";

import { ArrowDownRight, ArrowRight, ArrowUpRight } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge } from "@louez/ui";
import { cn, toStoreDate } from "@louez/utils";

import { getStoreDay, getStoreDayOffset } from "@/lib/dashboard/util.store-day";
import { getDetailedDuration } from "@/lib/utils/duration";
import { formatStoreDate } from "@/lib/utils/store-date";

import type { TodayOperation } from "./reservations-utils";

interface ReservationCardDatesProps {
  startDate: Date;
  endDate: Date;
  timezone: string;
  locale: string;
  now: Date;
  /** On the "today" list: whether it leaves or comes back today. */
  todayOperation: TodayOperation | null;
  /** `column`: its own column on a wide list. `inline`: on the name's line. */
  layout: "column" | "inline";
  className?: string;
}

/**
 * When a reservation runs, told as its two days: the day first (weekday and
 * date, or "Today" / "Tomorrow" / "Yesterday" when it is that close), its
 * hour quieter, and how long it lasts as a small fact. A same-day rental
 * names its day once and its two hours. On the "today" list the fact says
 * what the day holds for it instead (pickup, return).
 */
export function ReservationCardDates({
  startDate,
  endDate,
  timezone,
  locale,
  now,
  todayOperation,
  layout,
  className,
}: ReservationCardDatesProps) {
  const tCommon = useTranslations("common");
  const tAgenda = useTranslations("dashboard.home.today.agenda");
  const storeDay = getStoreDay(now, timezone);

  const dayLabel = (date: Date) => {
    const offset = getStoreDayOffset(storeDay, date);
    if (offset === 0) return tCommon("today");
    if (offset === 1) return tCommon("tomorrow");
    if (offset === -1) return tCommon("yesterday");
    return formatStoreDate(date, timezone, "WEEKDAY_DATE", locale);
  };
  const time = (date: Date) => formatStoreDate(date, timezone, "TIME_ONLY", locale);

  const startDay = dayLabel(startDate);
  const endDay = dayLabel(endDate);
  const sameDay = toStoreDate(startDate, timezone) === toStoreDate(endDate, timezone);

  const span = getDetailedDuration(startDate, endDate);
  const duration =
    span.days === 0
      ? tCommon("hours", { count: span.hours })
      : span.hours === 0
        ? tCommon("days", { count: span.days })
        : `${tCommon("days", { count: span.days })} ${span.hours}h`;

  const fact = todayOperation ? (
    <Badge variant="secondary" size="xs" className="shrink-0">
      {todayOperation === "departure" ? <ArrowUpRight /> : <ArrowDownRight />}
      {tAgenda(todayOperation)}
    </Badge>
  ) : (
    <Badge variant="tertiary" size="xs" className="shrink-0 font-body">
      {duration}
    </Badge>
  );

  const arrow = <ArrowRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />;

  if (layout === "inline") {
    return (
      <div className={cn("flex min-w-0 flex-wrap items-center gap-x-s gap-y-xxs", className)}>
        <span className="whitespace-nowrap">
          <span className="text-foreground">{startDay}</span>{" "}
          <span className="text-muted-foreground">{time(startDate)}</span>
        </span>
        {arrow}
        <span className="whitespace-nowrap">
          {!sameDay && <span className="text-foreground">{endDay} </span>}
          <span className="text-muted-foreground">{time(endDate)}</span>
        </span>
        {fact}
      </div>
    );
  }

  // Column: the two days on top, each hour under its day, and between the
  // hours how long it runs, like a span on a timeline. The cells keep the
  // same widths on every card, so the days and the facts line up down the
  // list. A same-day rental names its day once.
  return (
    <div
      className={cn(
        "grid min-w-0 grid-cols-[minmax(5.75rem,auto)_4rem_minmax(5.75rem,auto)] content-start items-center justify-start gap-x-xs",
        className,
      )}
    >
      {sameDay ? (
        <span className="col-span-3 flex h-6 items-center whitespace-nowrap text-foreground">
          {startDay}
        </span>
      ) : (
        <>
          <span className="flex h-6 items-center whitespace-nowrap text-foreground">
            {startDay}
          </span>
          <span className="flex justify-center">{arrow}</span>
          <span className="whitespace-nowrap text-foreground">{endDay}</span>
        </>
      )}
      <span className="text-muted-foreground">{time(startDate)}</span>
      <span className="flex justify-center">{fact}</span>
      <span className="text-muted-foreground">{time(endDate)}</span>
    </div>
  );
}
