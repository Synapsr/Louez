"use client";

import { useMemo } from "react";

import type { DistanceUnit } from "@louez/types";
import { distanceInUnit, formatDistance, formatDistanceUnit } from "@louez/utils";

import { useFormatLocale } from "@/hooks/use-format-locale";

/** Distances in the store's unit, as the reader writes them: "10.3 mi", "10,3 km". */
export const useFormatDistance = (unit: DistanceUnit) => {
  const { intl: locale } = useFormatLocale();

  return useMemo(
    () => ({
      unitLabel: formatDistanceUnit(unit, locale),
      /** A distance already in the store's unit, such as its maximum distance. */
      formatDistance: (distance: number) => formatDistance(distance, unit, locale),
      /** A measured distance: the one the fee is computed from. */
      formatMeasuredKm: (distanceKm: number, maximumFractionDigits?: number) =>
        formatDistance(distanceInUnit(distanceKm, unit), unit, locale, maximumFractionDigits),
    }),
    [locale, unit],
  );
};
