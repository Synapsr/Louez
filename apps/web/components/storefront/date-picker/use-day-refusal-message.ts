"use client";

import { useTranslations } from "next-intl";

import { useDurationLabel } from "@/hooks/use-duration-label";

import type { DayRefusal } from "./core/types";

/** One short line saying why the calendar refuses a day. */
export const useDayRefusalMessage = () => {
  const t = useTranslations("storefront.dateSelection");
  const durationLabel = useDurationLabel();

  return (refusal: DayRefusal): string => {
    switch (refusal.code) {
      case "past":
        return t("errors.startInPast");
      case "advance_notice":
        return t("errors.advanceNotice", { duration: durationLabel(refusal.minutes) });
      case "closure_period":
        return t("businessHours.closurePeriod", { name: refusal.name });
      case "store_closed":
        return t("businessHours.storeClosed");
      case "end_before_start":
        return t("errors.endBeforeStart");
      case "same_day_not_allowed":
        return t("errors.sameDayNotAllowed");
      case "unavailable":
        return t("errors.dayUnavailable");
    }
  };
};
