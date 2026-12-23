"use client";

import { useMemo, useRef } from "react";

import { cn } from "@louez/utils";

import { useFittingVariant } from "@/hooks/use-fitting-variant";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { formatStoreDate, type DateFormatPreset } from "@/lib/utils/store-date";

interface ResponsiveStoreDateProps {
  date: Date;
  timezone: string | null | undefined;
  /** The full reading, said on hover and to screen readers whatever is shown. */
  full?: DateFormatPreset;
  /** The reading used when the full one does not fit on the line. */
  short?: DateFormatPreset;
  className?: string;
}

/**
 * A date in the store's time zone, in full when its box is wide enough and
 * abbreviated when not, never wrapped. The box takes the room its row leaves
 * it (`min-w-0 flex-1` beside a label), so the choice follows the row's width.
 */
export const ResponsiveStoreDate = ({
  date,
  timezone,
  full = "FULL_DATETIME",
  short = "SHORT_DATETIME_WITH_YEAR",
  className,
}: ResponsiveStoreDateProps) => {
  const { intl: formatLocale } = useFormatLocale();
  const ref = useRef<HTMLTimeElement>(null);
  const variants = useMemo(
    () => [full, short].map((preset) => formatStoreDate(date, timezone, preset, formatLocale)),
    [date, formatLocale, full, short, timezone],
  );
  const variant = useFittingVariant(ref, variants);

  return (
    <time
      ref={ref}
      dateTime={date.toISOString()}
      title={variants[0]}
      className={cn("block min-w-0 truncate", className)}
    >
      {variants[variant]}
    </time>
  );
};
