"use client";

import { useCallback } from "react";

import { useTranslations } from "next-intl";

import { formatDurationLabel } from "@/lib/utils/util.duration-label";

/** A store rule's duration in minutes, in words: "1 jour", "3 heures". See `formatDurationLabel`. */
export const useDurationLabel = () => {
  const t = useTranslations();

  return useCallback((minutes: number) => formatDurationLabel(t, minutes), [t]);
};
