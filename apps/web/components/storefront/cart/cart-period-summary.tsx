"use client";

import { useLocale, useTranslations } from "next-intl";

import { cn } from "@louez/utils";

import type { CartPeriod } from "@/contexts/cart-context";
import { useStoreTimezone } from "@/contexts/store-context";
import { formatDetailedDuration } from "@/lib/utils/duration";
import { formatRentalPeriod } from "@/lib/utils/store-date";

interface CartPeriodSummaryProps {
  period: CartPeriod | null;
  /** The calendar days billed when the store's rule leaves the pickup day unbilled. */
  billedDays?: number | null;
  className?: string;
}

const toPeriodValue = (period: CartPeriod): { start: Date; end: Date } | null => {
  const start = new Date(period.startDate);
  const end = new Date(period.endDate);
  return Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) ? null : { start, end };
};

/**
 * The cart's rental period, stated rather than offered: the dates on one
 * side, how long they add up to on the other. The period is picked in the
 * catalogue and on the product page, so a control here would be a third
 * entry point for something the cart only reports. Nothing is rendered
 * without a period. When the pickup day is not billed, the length is the
 * days billed; the dates stay the real ones.
 */
export const CartPeriodSummary = ({ period, billedDays, className }: CartPeriodSummaryProps) => {
  const t = useTranslations("storefront.dateSelection");
  const locale = useLocale();
  const timezone = useStoreTimezone();
  const value = period ? toPeriodValue(period) : null;

  if (!value) {
    return null;
  }

  const duration = billedDays
    ? t("billedDaysPickupDayUnbilled", { days: billedDays })
    : formatDetailedDuration(value.start, value.end, {
        day: t("durationDay"),
        days: t("durationDays"),
        and: t("and"),
      });

  return (
    <div
      className={cn(
        "flex flex-wrap items-baseline justify-between gap-x-l gap-y-xs",
        "corner-xl px-xl py-l",
        "text-body-m",
        "bg-muted",
        className,
      )}
      data-slot="cart-period-summary"
    >
      <span className="min-w-0 font-medium">
        {formatRentalPeriod(value.start, value.end, { timezone, locale, style: "long" })}
      </span>
      <span className="shrink-0 text-muted-foreground">{duration}</span>
    </div>
  );
};
