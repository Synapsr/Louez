"use client";

import { useLocale } from "next-intl";

import { cn } from "@louez/utils";
import type { CountryTimezone } from "@louez/utils/country-timezone";

import { usePricingNow } from "@/hooks/use-pricing-now";
import { getTimezoneLabelParts } from "@/lib/utils/util.timezone-label";

interface TimezoneLabelProps extends CountryTimezone {
  /** Keeps to one line: the zone's name is cut short, never the place nor the time. */
  singleLine?: boolean;
}

/** A time zone and its time now, kept up to date: "Pacific Time, Los Angeles (10:42)". */
export const TimezoneLabel = ({ timezone, territory, singleLine = false }: TimezoneLabelProps) => {
  const locale = useLocale();
  const now = usePricingNow();
  const { name, detail } = getTimezoneLabelParts({ timezone, territory }, locale, now);
  // The server and the browser may name a zone differently, or be a minute apart.
  return (
    <span className={cn(singleLine && "flex min-w-0")}>
      <span className={cn(singleLine && "truncate")} suppressHydrationWarning>
        {name}
      </span>
      <span className={cn(singleLine && "shrink-0 whitespace-pre")} suppressHydrationWarning>
        {detail}
      </span>
    </span>
  );
};
