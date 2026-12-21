"use client";

import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";

import { cn } from "@louez/utils";

import type { DayAgenda } from "@/lib/dashboard/util.day-agenda";
import { clockTimeOptions } from "@/lib/i18n/clock-time";

import type { HomeCalendarDay, HomeReservation } from "./home-types";

/** Enough to tell the day at a glance; the rest is one click away. */
const PREVIEW_ROWS = 3;

interface WeekDayPreviewProps {
  day: HomeCalendarDay;
  /** The day's agenda, or null while it loads. */
  agenda: DayAgenda<HomeReservation> | null;
  timeZone: string;
}

/**
 * What a day of the week calendar holds, shown on hover: its first
 * hand-overs and returns — time, which way, who — and how many more.
 */
export const WeekDayPreview = ({ day, agenda, timeZone }: WeekDayPreviewProps) => {
  const t = useTranslations("dashboard.home.today");
  const format = useFormatter();
  const locale = useLocale();
  const total = day.departures + day.returns;
  const shown = agenda?.entries.slice(0, PREVIEW_ROWS) ?? [];

  return (
    <div className="flex w-60 flex-col gap-s py-xs text-start">
      <p className="font-heavy first-letter:uppercase">
        {format.dateTime(day.date, { weekday: "long", day: "numeric", month: "long", timeZone })}
      </p>
      {total === 0 ? (
        <p className="text-muted-foreground">{t("otherDay.emptyTitle")}</p>
      ) : agenda === null ? (
        <div aria-hidden className="flex flex-col gap-s py-xxs">
          {Array.from({ length: Math.min(total, PREVIEW_ROWS) }, (_, index) => (
            <span key={index} className="bg-muted h-3 w-full animate-pulse corner-full" />
          ))}
        </div>
      ) : (
        <>
          <ul className="flex flex-col gap-xs">
            {shown.map(({ kind, at, reservation }) => {
              const Icon = kind === "departure" ? ArrowUpRight : ArrowDownRight;
              return (
                <li key={`${kind}-${reservation.id}`} className="flex min-w-0 items-center gap-s">
                  <span className="text-muted-foreground font-data tabular-nums">
                    {format.dateTime(at, { ...clockTimeOptions(locale), timeZone })}
                  </span>
                  <Icon
                    aria-label={t(kind === "departure" ? "agenda.departure" : "agenda.return")}
                    strokeWidth={3}
                    className={cn(
                      "size-3 shrink-0",
                      kind === "departure" ? "text-success" : "text-primary-ink",
                    )}
                  />
                  <span className="min-w-0 truncate">
                    {`${reservation.customer.firstName} ${reservation.customer.lastName}`.trim()}
                  </span>
                </li>
              );
            })}
          </ul>
          {total > shown.length && (
            <p className="text-muted-foreground edge-t-s pt-s">
              <span className="text-foreground font-heavy">
                {t("week.more", { count: total - shown.length })}
              </span>
              {" · "}
              {t("week.clickToSee")}
            </p>
          )}
        </>
      )}
    </div>
  );
};
