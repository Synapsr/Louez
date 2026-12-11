"use client";

import Link from "next/link";

import { useTranslations } from "next-intl";

import { Badge } from "@louez/ui";
import { CartSolidIcon, EyeIcon, ProductSolidIcon } from "@louez/ui/icons";

import { DashboardEmptyState } from "@/components/dashboard/shared/dashboard-empty-state";

import { useFormatLocale } from "@/hooks/use-format-locale";

import { createAnalyticsNumberFormat } from "./stats-grid";

export interface TopProductData {
  productId: string;
  productName: string;
  views: number;
  cartAdditions: number;
  conversions: number;
}

interface TopProductsAnalyticsProps {
  products: TopProductData[];
}

export const TopProductsAnalytics = ({ products }: TopProductsAnalyticsProps) => {
  const t = useTranslations("dashboard.analytics");
  const { intl } = useFormatLocale();
  const numberFormat = createAnalyticsNumberFormat(intl);
  const rateFormat = createAnalyticsNumberFormat(intl, {
    style: "percent",
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });

  if (products.length === 0) {
    return <DashboardEmptyState icon={ProductSolidIcon} description={t("noProducts")} />;
  }

  const maxViews = Math.max(...products.map((product) => product.views), 1);

  return (
    // A ruled list, like the other dashboard lists: no bordered box inside the card.
    <ul className="divide-border/60 -mt-xs divide-y">
      {products.map((product, index) => {
        const viewsPercentage = (product.views / maxViews) * 100;
        const conversionRate =
          product.views > 0
            ? rateFormat(Math.round((product.conversions / product.views) * 1000) / 1000)
            : createAnalyticsNumberFormat(intl, { style: "percent" })(0);

        return (
          <li key={product.productId} className="py-l">
            <div className="flex min-w-0 flex-col gap-s sm:flex-row sm:items-center sm:justify-between sm:gap-xl">
              <div className="flex min-w-0 items-center gap-l">
                <Badge
                  variant="secondary"
                  className="size-6 shrink-0 justify-center corner-full tabular-nums"
                >
                  {index + 1}
                </Badge>
                <Link
                  href={`/dashboard/products/${product.productId}`}
                  title={product.productName}
                  className="focus-visible:ring-ring truncate corner-s font-medium hover:underline focus-visible:ring-2 focus-visible:outline-none"
                >
                  {product.productName}
                </Link>
              </div>

              <div className="flex shrink-0 items-center gap-l text-body-m max-sm:pl-[calc(var(--space-xxl)*1.5)]">
                <span className="text-muted-foreground flex items-center gap-xs">
                  <EyeIcon className="size-4" />
                  <span className="tabular-nums">{numberFormat(product.views)}</span>
                </span>
                <span className="text-muted-foreground flex items-center gap-xs">
                  <CartSolidIcon className="size-4" />
                  <span className="tabular-nums">{numberFormat(product.cartAdditions)}</span>
                </span>
                <Badge variant="secondary" className="tabular-nums">
                  {conversionRate}
                </Badge>
              </div>
            </div>

            {/* Relative-volume bar: a thin meter under the row instead of a tinted box. */}
            <div
              aria-hidden="true"
              className="bg-muted ms-[calc(var(--space-xxl)*1.5)] mt-m h-1 overflow-hidden corner-full"
            >
              <div
                className="bg-primary/50 h-full corner-full"
                style={{ width: `${viewsPercentage}%` }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
};
