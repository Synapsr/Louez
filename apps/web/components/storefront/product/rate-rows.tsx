"use client";

import { Badge } from "@louez/ui";
import { cn } from "@louez/utils";

import type { StorefrontRateRow } from "@/lib/utils/util.storefront-pricing";

import { useFormatMoney } from "@/hooks/use-format-money";
import { usePeriodLabel } from "@/hooks/use-period-label";

import { useDiscountVisibility } from "@/contexts/store-context";

import { getRateRowUnitPrice } from "./util.rate-rows";

interface RateRowsProps {
  rows: StorefrontRateRow[];
  className?: string;
  comparisonPeriodMinutes?: number;
}

/**
 * A product's rate grid as rows: period, promo badge when the store
 * advertises the discount, price and unit price. Shared by the product page
 * rates card and anything else that lists tiers.
 */
export const RateRows = ({ rows, className, comparisonPeriodMinutes }: RateRowsProps) => {
  const formatMoney = useFormatMoney();
  const formatPeriodLabel = usePeriodLabel();
  const isDiscountVisible = useDiscountVisibility();

  return (
    <ul className={cn("flex flex-col divide-y divide-border/60", className)} data-slot="rate-rows">
      {rows.map((row) => {
        const comparisonPeriod =
          comparisonPeriodMinutes ?? rows[0]?.periodMinutes ?? row.periodMinutes;
        const unitPrice = getRateRowUnitPrice(row.price, row.periodMinutes, comparisonPeriod);

        return (
          <li key={row.id} className="flex items-center justify-between gap-xl py-l text-body-m">
            <span className="flex min-w-0 flex-wrap items-center gap-m">
              <span className="font-medium">
                {formatPeriodLabel(row.periodMinutes, { alwaysShowCount: true })}
              </span>
              {isDiscountVisible(row.reductionPercent) ? (
                <Badge variant="promo">-{Math.floor(row.reductionPercent)}%</Badge>
              ) : null}
            </span>
            <span className="flex shrink-0 flex-col items-end gap-xxs tabular-nums">
              <span className="flex items-baseline gap-m">
                {row.compareAt && isDiscountVisible(row.reductionPercent) ? (
                  <s className="text-body-s text-muted-foreground">{formatMoney(row.compareAt)}</s>
                ) : null}
                <span className="font-heavy tracking-xs">{formatMoney(row.price)}</span>
              </span>
              {unitPrice ? (
                <span className="text-body-s text-muted-foreground">
                  {formatMoney(unitPrice.amount)} /{" "}
                  {formatPeriodLabel(unitPrice.unitPeriodMinutes)}
                </span>
              ) : null}
            </span>
          </li>
        );
      })}
    </ul>
  );
};
