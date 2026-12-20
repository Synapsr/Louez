"use client";

import { toZonedTime } from "date-fns-tz";
import { useFormatter, useTranslations } from "next-intl";

import { Tooltip, TooltipContent, TooltipTrigger } from "@louez/ui";
import { cn } from "@louez/utils";

import type { DayAgenda } from "@/lib/dashboard/util.day-agenda";

import type { HomeCalendarDay, HomeReservation } from "./home-types";
import { WeekDayPreview } from "./week-day-preview";

interface WeekDayButtonProps {
  day: HomeCalendarDay;
  isToday: boolean;
  isSelected: boolean;
  isLoading: boolean;
  /** The day's agenda for its preview, or null while it loads. */
  agenda: DayAgenda<HomeReservation> | null;
  timeZone: string;
  onSelect: (date: Date) => void;
}

/**
 * One day of the home's week calendar: its name, its number, its hand-overs
 * and returns; hovered, a preview of them; picked, its agenda in the card.
 */
export const WeekDayButton = ({
  day,
  isToday,
  isSelected,
  isLoading,
  agenda,
  timeZone,
  onSelect,
}: WeekDayButtonProps) => {
  const t = useTranslations("dashboard.home");
  const format = useFormatter();
  const weekday = toZonedTime(day.date, timeZone).getDay();
  const isWeekend = weekday === 0 || weekday === 6;
  const busy = day.departures + day.returns > 0;

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            onClick={() => onSelect(day.date)}
            aria-pressed={isSelected}
            aria-label={[
              format.dateTime(day.date, {
                weekday: "long",
                day: "numeric",
                month: "long",
                timeZone,
              }),
              day.departures > 0 ? t("upcoming.departures", { count: day.departures }) : null,
              day.returns > 0 ? t("upcoming.returns", { count: day.returns }) : null,
            ]
              .filter(Boolean)
              .join(", ")}
            // The chosen day is a solid Outremer block (the one colour means
            // "chosen"); today, when not chosen, is an Outremer figure only.
            // The weekend keeps a faint stone wash, never mistaken for either.
            className={cn(
              "relative flex flex-col items-center gap-xxs",
              "corner-l py-s",
              "transition-colors",
              "focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none",
              isSelected
                ? "bg-primary text-primary-foreground"
                : cn("hover:bg-accent", isWeekend && "bg-muted/70"),
            )}
          />
        }
      >
        <span
          className={cn(
            "text-body-xs font-medium uppercase",
            isSelected
              ? "text-primary-foreground/80"
              : isToday
                ? "text-primary-ink"
                : "text-muted-foreground",
          )}
        >
          {format.dateTime(day.date, { weekday: "short", timeZone })}
        </span>
        <span
          className={cn(
            "flex h-5 min-w-5 items-center justify-center",
            "corner-full px-xs",
            "text-body-s font-heavy tabular-nums",
            isToday && !isSelected && "text-primary-ink",
          )}
        >
          {format.dateTime(day.date, { day: "numeric", timeZone })}
        </span>
        <span className="flex h-3.5 items-center gap-xs font-data text-body-xs font-heavy tabular-nums">
          {isLoading ? (
            <span aria-hidden className="bg-border h-1.5 w-5 animate-pulse corner-full" />
          ) : (
            <>
              {day.departures > 0 && (
                <span className={isSelected ? undefined : "text-reservation-confirmed-text"}>
                  ↗{day.departures}
                </span>
              )}
              {day.returns > 0 && (
                <span className={isSelected ? undefined : "text-foreground/70"}>
                  ↙{day.returns}
                </span>
              )}
              {!busy && (
                <span
                  aria-hidden
                  className={cn(
                    "size-1 corner-full",
                    isSelected ? "bg-primary-foreground/50" : "bg-border",
                  )}
                />
              )}
            </>
          )}
        </span>
      </TooltipTrigger>
      <TooltipContent side="bottom">
        <WeekDayPreview day={day} agenda={agenda} timeZone={timeZone} />
      </TooltipContent>
    </Tooltip>
  );
};
