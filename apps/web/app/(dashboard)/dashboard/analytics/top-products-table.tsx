"use client";

import Link from "next/link";

import { useTranslations } from "next-intl";

import {
  Badge,
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@louez/ui";
import { formatCurrency } from "@louez/utils";

import { useFormatLocale } from "@/hooks/use-format-locale";

import { AnalyticsNothing } from "./analytics-section";

interface TopProduct {
  productId: string | null;
  productName: string;
  totalQuantity: number;
  totalRevenue: string;
  reservationCount: number;
}

interface TopProductsTableProps {
  products: TopProduct[];
  /** Allocated receipts of every product over the period, top 10 or not. */
  catalogRevenue: number;
  totalRevenue: number;
  nonCatalogRevenue: number;
  unallocatedRevenue: number;
  /** Distinct products that brought receipts over the period. */
  productCount: number;
  /** The store's current currency, the one these figures are counted in. */
  currency: string;
  readOnly?: boolean;
}

/** Gold / silver / bronze for the podium, muted numbers below. */
const RANK_VARIANTS = ["review", "expired", "pending"] as const;

export const TopProductsTable = ({
  products,
  catalogRevenue,
  totalRevenue,
  nonCatalogRevenue,
  unallocatedRevenue,
  productCount,
  currency,
  readOnly = false,
}: TopProductsTableProps) => {
  const t = useTranslations("dashboard.statistics");
  const { intl: formatLocale } = useFormatLocale();
  const money = (amount: number) => formatCurrency(amount, currency, formatLocale);

  if (products.length === 0 && totalRevenue === 0) {
    return <AnalyticsNothing>{t("noRentalData")}</AnalyticsNothing>;
  }

  // What the ten rows leave out, so the footer adds up to the receipts KPI.
  const othersCount = Math.max(productCount - products.length, 0);
  const othersRevenue =
    catalogRevenue -
    products.reduce(
      (sum, product) => sum + Math.round(parseFloat(product.totalRevenue) * 100) / 100,
      0,
    );

  return (
    <div data-demo-target="analytics-top-products" className="-mx-xs overflow-x-auto px-xs">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-10 sm:w-12.5">#</TableHead>
            <TableHead>{t("topProducts.product")}</TableHead>
            <TableHead className="text-center">{t("topProducts.rentals")}</TableHead>
            <TableHead className="hidden text-center md:table-cell">
              {t("topProducts.totalQuantity")}
            </TableHead>
            <TableHead className="text-right">{t("topProducts.revenue")}</TableHead>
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
              {/* Below `md` the name takes what the figures leave (`w-full max-w-0`)
                  — on two lines at most — and the total quantity moves under it,
                  so every column fits. */}
              <TableCell className="w-full max-w-0 md:w-auto md:max-w-55">
                <Link
                  href={readOnly ? "#" : `/dashboard/products/${product.productId}`}
                  prefetch={readOnly ? false : undefined}
                  onClick={readOnly ? (event) => event.preventDefault() : undefined}
                  aria-disabled={readOnly || undefined}
                  title={product.productName}
                  className="focus-visible:ring-ring line-clamp-2 corner-s font-medium break-words whitespace-normal hover:underline focus-visible:ring-2 focus-visible:outline-none md:block md:truncate md:line-clamp-none"
                >
                  {product.productName}
                </Link>
                <span className="text-muted-foreground block truncate text-body-s tabular-nums md:hidden">
                  {t("topProducts.units", { count: product.totalQuantity })}
                </span>
              </TableCell>
              <TableCell className="text-center tabular-nums">{product.reservationCount}</TableCell>
              <TableCell className="text-muted-foreground hidden text-center tabular-nums md:table-cell">
                {t("topProducts.units", { count: product.totalQuantity })}
              </TableCell>
              <TableCell className="text-right font-medium tabular-nums whitespace-nowrap">
                {money(parseFloat(product.totalRevenue))}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          {othersCount > 0 && (
            <TableRow>
              <TableCell
                colSpan={3}
                className="text-muted-foreground font-regular whitespace-normal"
              >
                {t("topProducts.othersRow", { count: othersCount })}
              </TableCell>
              <TableCell className="hidden md:table-cell" />
              <TableCell className="text-muted-foreground text-right font-regular tabular-nums whitespace-nowrap">
                {money(othersRevenue)}
              </TableCell>
            </TableRow>
          )}
          {nonCatalogRevenue !== 0 && (
            <TableRow>
              <TableCell colSpan={3} className="whitespace-normal">
                {t("topProducts.nonCatalog")}
              </TableCell>
              <TableCell className="hidden md:table-cell" />
              <TableCell className="text-right tabular-nums whitespace-nowrap">
                {money(nonCatalogRevenue)}
              </TableCell>
            </TableRow>
          )}
          {unallocatedRevenue !== 0 && (
            <TableRow>
              <TableCell colSpan={3} className="whitespace-normal">
                {t("topProducts.unallocated")}
              </TableCell>
              <TableCell className="hidden md:table-cell" />
              <TableCell className="text-right tabular-nums whitespace-nowrap">
                {money(unallocatedRevenue)}
              </TableCell>
            </TableRow>
          )}
          <TableRow>
            <TableCell colSpan={3} className="whitespace-normal">
              {t("topProducts.totalRow")}
            </TableCell>
            <TableCell className="hidden md:table-cell" />
            <TableCell className="text-right tabular-nums whitespace-nowrap">
              {money(totalRevenue)}
            </TableCell>
          </TableRow>
        </TableFooter>
      </Table>
    </div>
  );
};
