"use client";

import { useCallback } from "react";
import { useTranslations } from "next-intl";

import type { LateFeeRule } from "@louez/types";

import { useFormatLocale } from "@/hooks/use-format-locale";
import { useFormatMoney } from "@/hooks/use-format-money";
import { formatLateDuration, lateFeeTerms } from "@/lib/reservations/util.late-fee-terms";

/** A late fee rule and a lateness in the reader's language (util.late-fee-terms.ts). */
export const useLateFeeWords = (currency?: string) => {
  const t = useTranslations("common.lateFee");
  const formatMoney = useFormatMoney();
  const { intl: locale } = useFormatLocale();

  return {
    terms: useCallback(
      (rule: LateFeeRule) =>
        lateFeeTerms(rule, {
          t: (key, values) => t(key, values),
          money: (amount) => formatMoney(amount, { currency }),
          locale,
        }),
      [t, formatMoney, currency, locale],
    ),
    late: useCallback((minutes: number) => formatLateDuration(minutes, locale), [locale]),
  };
};
