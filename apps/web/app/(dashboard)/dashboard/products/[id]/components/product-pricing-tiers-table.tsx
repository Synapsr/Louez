"use client";

import { useState } from "react";

import { ChevronDown, ChevronUp } from "lucide-react";
import { useTranslations } from "next-intl";

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@louez/ui";
import { applyProductPromotion, formatCurrency } from "@louez/utils";
import type { ProductPromotion } from "@louez/types";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { usePeriodLabel } from "@/hooks/use-period-label";

/** Rows kept on screen before the merchant asks for the whole grid. */
const COLLAPSED_ROW_COUNT = 5;

interface ProductPricingTiersTableTier {
  id: string;
  period: number | null;
  price: string | null;
}

interface ProductPricingTiersTableProps {
  tiers: ProductPricingTiersTableTier[];
  currency: string;
  promotion?: ProductPromotion | null;
  timezone?: string;
}

export const ProductPricingTiersTable = ({
  tiers,
  currency,
  promotion,
  timezone,
}: ProductPricingTiersTableProps) => {
  const t = useTranslations("dashboard.products.detail.info");
  const tCommon = useTranslations("common");
  const { intl: formatLocale } = useFormatLocale();
  const tForm = useTranslations("dashboard.products.form");
  const periodLabel = usePeriodLabel();
  const [isExpanded, setIsExpanded] = useState(false);

  if (tiers.length === 0) return null;

  const hiddenCount = tiers.length - COLLAPSED_ROW_COUNT;
  // A grid that only overflows by a row is cheaper to read than to unfold.
  const isCollapsible = hiddenCount > 1;
  const visibleTiers = isCollapsible && !isExpanded ? tiers.slice(0, COLLAPSED_ROW_COUNT) : tiers;

  return (
    <div className="overflow-hidden corner-s edge-s">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{tForm("pricingTiers.fromDuration")}</TableHead>
            <TableHead className="text-right">{tCommon("price")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {visibleTiers.map((tier) => {
            const price = tier.price
              ? applyProductPromotion(parseFloat(tier.price), promotion, timezone)
              : null;
            return (
              <TableRow key={tier.id}>
                <TableCell>
                  {tier.period ? periodLabel(tier.period, { alwaysShowCount: true }) : "—"}
                </TableCell>
                <TableCell className="text-right">
                  <span className="inline-flex flex-wrap items-baseline justify-end gap-m tabular-nums">
                    {price?.promotion && (
                      <s className="text-body-s text-muted-foreground">
                        {formatCurrency(price.promotion.originalSubtotal, currency, formatLocale)}
                      </s>
                    )}
                    <span>
                      {price ? formatCurrency(price.subtotal, currency, formatLocale) : "—"}
                    </span>
                  </span>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      {isCollapsible && (
        <button
          type="button"
          aria-expanded={isExpanded}
          onClick={() => setIsExpanded((expanded) => !expanded)}
          className="text-muted-foreground hover:bg-muted/50 hover:text-foreground focus-visible:ring-ring flex w-full items-center justify-center gap-s edge-t-s px-l py-m text-body-s font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none"
        >
          {isExpanded ? (
            <>
              {t("ratesShowLess")}
              <ChevronUp className="size-3.5" />
            </>
          ) : (
            <>
              {t("ratesShowMore", { count: tiers.length })}
              <ChevronDown className="size-3.5" />
            </>
          )}
        </button>
      )}
    </div>
  );
};
