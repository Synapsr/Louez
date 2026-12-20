"use client";

import Link from "next/link";

import { useTranslations } from "next-intl";

import { Badge, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@louez/ui";

import { useFormatLocale } from "@/hooks/use-format-locale";

import { AnalyticsNothing } from "./analytics-section";
import { createAnalyticsNumberFormat } from "./analytics-number-format";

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

/** Gold / silver / bronze for the podium, muted numbers below: the sales rankings' own. */
const RANK_VARIANTS = ["review", "expired", "pending"] as const;

/**
 * The most viewed products as a ranking, like the sales page's: views,
 * cart additions and the share of views that ended in an order, each in
 * its named column instead of behind an icon.
 */
export const TopProductsAnalytics = ({ products }: TopProductsAnalyticsProps) => {
  const t = useTranslations("dashboard.analytics");
  const tStatistics = useTranslations("dashboard.statistics");
  const { intl } = useFormatLocale();
  const numberFormat = createAnalyticsNumberFormat(intl);
  const rateFormat = createAnalyticsNumberFormat(intl, {
    style: "percent",
    maximumFractionDigits: 1,
  });

  if (products.length === 0) {
    return <AnalyticsNothing>{t("noProducts")}</AnalyticsNothing>;
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-10 sm:w-12.5">#</TableHead>
          <TableHead>{tStatistics("topProducts.product")}</TableHead>
          <TableHead className="text-right">{t("funnel.productViews")}</TableHead>
          <TableHead className="hidden text-right md:table-cell">
            {t("funnel.cartAdditions")}
          </TableHead>
          <TableHead className="hidden text-right sm:table-cell">{t("conversionRate")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {products.map((product, index) => (
          <TableRow key={product.productId}>
            <TableCell className="font-medium">
              {index < RANK_VARIANTS.length ? (
                <Badge variant={RANK_VARIANTS[index]} className="tabular-nums">
                  {index + 1}
                </Badge>
              ) : (
                <span className="text-muted-foreground tabular-nums">{index + 1}</span>
              )}
            </TableCell>
            <TableCell className="w-full max-w-0">
              <Link
                href={`/dashboard/products/${product.productId}`}
                title={product.productName}
                className="focus-visible:ring-ring block truncate corner-s font-medium hover:underline focus-visible:ring-2 focus-visible:outline-none"
              >
                {product.productName}
              </Link>
            </TableCell>
            <TableCell className="text-right tabular-nums">{numberFormat(product.views)}</TableCell>
            <TableCell className="text-muted-foreground hidden text-right tabular-nums md:table-cell">
              {numberFormat(product.cartAdditions)}
            </TableCell>
            <TableCell className="hidden text-right tabular-nums sm:table-cell">
              {rateFormat(product.views > 0 ? product.conversions / product.views : 0)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
};
