"use client";

import { useTranslations } from "next-intl";
import { Info } from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@louez/ui";
import { formatCurrency } from "@louez/utils";
import type { BookingAttributeAxis, ProductTaxSettings } from "@louez/types";

import { useStoreTimezone } from "@/contexts/store-context";
import { formatWrittenDate } from "@/lib/utils/store-date";
import { useFormatLocale } from "@/hooks/use-format-locale";

interface ProductQuickFactsProduct {
  createdAt: Date;
  updatedAt: Date;
  deposit: string | null;
  taxSettings: ProductTaxSettings | null;
  bookingAttributeAxes: BookingAttributeAxis[] | null;
}

export interface ProductQuickFactsProps {
  product: ProductQuickFactsProduct;
  currency: string;
}

export const ProductQuickFactsView = ({ product, currency }: ProductQuickFactsProps) => {
  const t = useTranslations("dashboard.products.detail.quickFacts");
  const { intl: formatLocale } = useFormatLocale();
  const timezone = useStoreTimezone();

  const depositAmount = product.deposit ? parseFloat(product.deposit) : 0;
  const taxLabel = product.taxSettings?.inheritFromStore
    ? t("taxInherited")
    : product.taxSettings?.customRate != null
      ? t("taxCustomRate", { rate: product.taxSettings.customRate })
      : t("taxInherited");

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-m text-body-l">
          <Info className="h-4 w-4" />
          {t("title")}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-l text-body-m">
        <div className="flex items-baseline justify-between gap-l">
          <span className="shrink-0 text-muted-foreground">{t("createdAt")}</span>
          <span className="min-w-0 text-right">
            {formatWrittenDate(product.createdAt, timezone, "day", formatLocale)}
          </span>
        </div>
        <div className="flex items-baseline justify-between gap-l">
          <span className="shrink-0 text-muted-foreground">{t("updatedAt")}</span>
          <span className="min-w-0 text-right">
            {formatWrittenDate(product.updatedAt, timezone, "day", formatLocale)}
          </span>
        </div>
        <div className="flex items-baseline justify-between gap-l">
          <span className="shrink-0 text-muted-foreground">{t("deposit")}</span>
          <span className="min-w-0 text-right">
            {depositAmount > 0
              ? formatCurrency(depositAmount, currency, formatLocale)
              : t("noDeposit")}
          </span>
        </div>
        <div className="flex items-baseline justify-between gap-l">
          <span className="shrink-0 text-muted-foreground">{t("tax")}</span>
          <span className="min-w-0 text-right">{taxLabel}</span>
        </div>
        {product.bookingAttributeAxes && product.bookingAttributeAxes.length > 0 && (
          <div className="flex items-start justify-between gap-l">
            <span className="shrink-0 text-muted-foreground">{t("bookingAxes")}</span>
            <span className="min-w-0 text-right">
              {product.bookingAttributeAxes.map((axis) => axis.label).join(", ")}
            </span>
          </div>
        )}
      </CardContent>
    </Card>
  );
};
