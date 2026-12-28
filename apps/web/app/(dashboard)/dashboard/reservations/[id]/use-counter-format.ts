"use client";

import { useMemo } from "react";
import { useFormatter, useTranslations } from "next-intl";

import { formatCurrency } from "@louez/utils";

import { useFormatLocale } from "@/hooks/use-format-locale";
import { formatLateDuration } from "@/lib/reservations/util.late-fee-terms";
import { formatStoreDate } from "@/lib/utils/store-date";

import type { CounterFormat } from "./util.reservation-counter";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const dayKey = (date: Date, timeZone: string | undefined) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);

/**
 * The counter's words and formats: the member's language, the store's time
 * zone and clock, the reservation's currency. Spans and days come from the
 * browser's own locale data (`Intl`), so they read right in every language.
 */
export const useCounterFormat = ({
  now,
  timezone,
  currency,
}: {
  now: Date;
  timezone: string | undefined;
  currency: string;
}): CounterFormat => {
  const t = useTranslations("dashboard.reservations");
  const formatter = useFormatter();
  const { intl: locale } = useFormatLocale();

  return useMemo(() => {
    const unit = (
      value: number,
      unit: "minute" | "hour" | "day",
      display: "narrow" | "short" | "long",
    ) => new Intl.NumberFormat(locale, { style: "unit", unit, unitDisplay: display }).format(value);
    const span = (ms: number) => {
      const abs = Math.abs(ms);
      // Hours the narrow way ("12h", "12 h"): the short one reads "12 hrs" in English.
      if (abs < HOUR) return unit(Math.max(1, Math.round(abs / MINUTE)), "minute", "short");
      if (abs < DAY) {
        const hours = Math.floor(abs / HOUR);
        const minutes = Math.round((abs % HOUR) / MINUTE);
        // Minutes only while they still matter.
        return minutes > 0 && hours < 6
          ? `${unit(hours, "hour", "narrow")} ${unit(minutes, "minute", "short")}`
          : unit(hours, "hour", "narrow");
      }
      return unit(Math.round(abs / DAY), "day", "long");
    };
    const relativeDay = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
    const isToday = (date: Date) => dayKey(date, timezone) === dayKey(now, timezone);
    return {
      t: (key, values) => t(key, values),
      money: (amount) => formatCurrency(amount, currency, locale),
      dateTime: (date) => formatStoreDate(date, timezone, "SHORT_DATETIME", locale),
      fullDateTime: (date) => formatStoreDate(date, timezone, "FULL_DATETIME", locale),
      dateShort: (date) => formatStoreDate(date, timezone, "SHORTEST_DATE", locale),
      time: (date) => formatStoreDate(date, timezone, "TIME_ONLY", locale),
      day: (date) => {
        const key = dayKey(date, timezone);
        for (const offset of [0, 1, -1]) {
          if (key === dayKey(new Date(now.getTime() + offset * DAY), timezone)) {
            return relativeDay.format(offset, "day");
          }
        }
        return formatStoreDate(date, timezone, "WEEKDAY_DATE", locale);
      },
      relative: (date) => formatter.relativeTime(date, now),
      span,
      late: (ms) => formatLateDuration(ms / MINUTE, locale),
      isToday,
      length: (start, end) => {
        const ms = Math.max(0, end.getTime() - start.getTime());
        const days = Math.floor(ms / DAY);
        const hours = Math.round((ms % DAY) / HOUR);
        if (days === 0) return unit(hours, "hour", "long");
        return hours > 0
          ? `${unit(days, "day", "long")} ${unit(hours, "hour", "narrow")}`
          : unit(days, "day", "long");
      },
    };
  }, [t, formatter, locale, now, timezone, currency]);
};
