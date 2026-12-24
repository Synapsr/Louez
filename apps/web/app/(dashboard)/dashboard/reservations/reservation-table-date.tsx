"use client";

import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { useTranslations } from "next-intl";

import { Tooltip, TooltipContent, TooltipTrigger } from "@louez/ui";

import { useFormatLocale } from "@/hooks/use-format-locale";
import { isSameStoreYear } from "@/lib/dashboard/util.store-day";
import { formatStoreDate } from "@/lib/utils/store-date";

import type { TodayOperation } from "./reservations-utils";

interface ReservationTableDateProps {
  date: Date;
  /** The store's, resolved. */
  timezone: string;
  now: Date;
  /** On the "today" list, when this date is today's departure or return. */
  operation: TodayOperation | null;
}

/**
 * A start or an end of the table on one line, in the store's time zone and
 * the member's regional format: weekday, date and time, the year only when
 * it is not the store's current one. The full date on hover.
 */
export const ReservationTableDate = ({
  date,
  timezone,
  now,
  operation,
}: ReservationTableDateProps) => {
  const { intl: formatLocale } = useFormatLocale();
  const tAgenda = useTranslations("dashboard.home.today.agenda");
  const preset = isSameStoreYear(date, now, timezone)
    ? "SHORT_DATETIME"
    : "SHORT_DATETIME_WITH_YEAR";
  const Icon = operation === "departure" ? ArrowUpRight : ArrowDownRight;

  return (
    <span className="flex items-center gap-xs whitespace-nowrap">
      {operation && (
        <Tooltip>
          <TooltipTrigger render={<span className="flex shrink-0 text-foreground" />}>
            <Icon aria-hidden className="size-3.5" />
            <span className="sr-only">{tAgenda(operation)}</span>
          </TooltipTrigger>
          <TooltipContent>{tAgenda(operation)}</TooltipContent>
        </Tooltip>
      )}
      <time
        dateTime={date.toISOString()}
        title={formatStoreDate(date, timezone, "FULL_DATETIME", formatLocale)}
      >
        {formatStoreDate(date, timezone, preset, formatLocale)}
      </time>
    </span>
  );
};
