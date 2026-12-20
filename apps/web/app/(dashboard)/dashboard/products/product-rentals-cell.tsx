"use client";

import { useTranslations } from "next-intl";

import { Tooltip, TooltipContent, TooltipTrigger } from "@louez/ui";
import { cn, formatCurrency } from "@louez/utils";

import { useFormatLocale } from "@/hooks/use-format-locale";

import type { CatalogPerformance, ProductRentals } from "./utils/util.product-performance";

/**
 * A product's rentals over the last 30 days: the figure, and a short bar
 * measured against the most rented product (a full bar is the top of the
 * catalogue, none at all nobody rented it). The tooltip gives the rank and
 * the money behind it.
 */
export const ProductRentalsCell = ({
  rentals,
  performance,
}: {
  rentals: ProductRentals;
  performance: CatalogPerformance;
}) => {
  const t = useTranslations("dashboard.products.performance");
  const { intl: formatLocale } = useFormatLocale();
  const share = performance.maxRentals > 0 ? rentals.rentals / performance.maxRentals : 0;

  return (
    <Tooltip>
      <TooltipTrigger
        render={<span className="inline-flex items-center gap-s tabular-nums" />}
        aria-label={t("rentals", { count: rentals.rentals })}
      >
        <span className={cn("w-6 text-right", rentals.rentals === 0 && "text-muted-foreground")}>
          {rentals.rentals}
        </span>
        <span aria-hidden="true" className="bg-muted h-1 w-12 overflow-hidden corner-full">
          <span
            className="bg-foreground/70 block h-full corner-full"
            style={{ width: `${Math.round(share * 100)}%` }}
          />
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-64 flex-col">
        <span className="block font-medium">
          {t("rentals", { count: rentals.rentals })}
          {rentals.rank !== null && (
            <>
              {" · "}
              {t("rank", { rank: rentals.rank, total: performance.rankedCount })}
            </>
          )}
        </span>
        {rentals.rentals > 0 && (
          <span className="block">
            {t("received", {
              amount: formatCurrency(Number(rentals.revenue), performance.currency, formatLocale),
            })}
          </span>
        )}
        <span className="text-muted-foreground block">{t("basis")}</span>
      </TooltipContent>
    </Tooltip>
  );
};
