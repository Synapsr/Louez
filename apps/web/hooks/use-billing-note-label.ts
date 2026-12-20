"use client";

import { useCallback } from "react";

import { useTranslations } from "next-intl";

import { usePeriodLabel } from "@/hooks/use-period-label";
import type { LineBillingNote } from "@/lib/reservations/util.billed-duration";

/**
 * Words for how a line was billed: the storefront's own label ("Forfait
 * appliqué : 1 semaine", "Tarif calculé au prorata"), then the billed length
 * when it is not the rental's ("2 jours, 20 heures facturés 1 semaine").
 */
export const useBillingNoteLabel = () => {
  const tBooking = useTranslations("storefront.product.booking");
  const t = useTranslations("dashboard.reservations");
  const formatPeriod = usePeriodLabel();

  return useCallback(
    (note: LineBillingNote | null, durationLabel: string): string[] => {
      if (!note) return [];

      const { detail, billedMinutes } = note;
      const parts: string[] = [];

      if (detail) {
        parts.push(
          detail.mode === "prorated"
            ? tBooking("proratedPrice")
            : detail.mode === "package"
              ? tBooking(detail.count > 1 ? "packagesApplied" : "packageApplied", {
                  period: formatPeriod(detail.periodMinutes, { alwaysShowCount: true }),
                  count: detail.count,
                })
              : tBooking("rateApplied", {
                  period: formatPeriod(detail.periodMinutes, { alwaysShowCount: true }),
                }),
        );
      }
      if (billedMinutes !== null) {
        parts.push(
          t("billedAs", {
            duration: durationLabel,
            billed: formatPeriod(billedMinutes, { alwaysShowCount: true }),
          }),
        );
      }

      return parts;
    },
    [formatPeriod, t, tBooking],
  );
};
