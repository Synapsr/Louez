"use client";
import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { ArrowRight, Calendar, Package, Tag, Truck } from "lucide-react";
import {
  Badge,
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from "@louez/ui";
import { ShieldSolidIcon } from "@louez/ui/icons";
import type { ReservationReturn } from "@louez/api/contracts/reservations";
import type { BookingAttributeAxis } from "@louez/types";
import { formatCurrency, formatNumber } from "@louez/utils";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { describeLineAttributes } from "@/lib/reservations/util.line-attributes";
import {
  getReservationTotalsRows,
  toReservationTotalsAmounts,
  type ReservationTotalsRowKind,
} from "@/lib/reservations/util.reservation-totals-rows";
import { formatStoreDate } from "@/lib/utils/store-date";
import { returnedSummary } from "./util.partial-returns";

export interface ReservationDisplayItem {
  id: string;
  productId?: string | null;
  quantity: number;
  unitPrice: string;
  totalPrice: string;
  selectedAttributes?: Record<string, string> | null;
  /** The exact combination booked; null when the line left a choice open. */
  combinationKey?: string | null;
  productSnapshot?: { name?: string; selectedAttributes?: Record<string, string> | null } | null;
  product?: {
    name: string;
    bookingAttributeAxes?: BookingAttributeAxis[] | null;
    trackUnits?: boolean | null;
  } | null;
  assignedUnits?: { productUnitId: string }[];
  /** Its partial returns, the undone ones included. */
  returns?: readonly ReservationReturn[];
}
export interface ReservationItemsDisplay {
  items?: ReservationDisplayItem[];
  taxAmount?: string | null;
  subtotalExclTax?: string | null;
  subtotalAmount: string;
  /**
   * How its prices were given (slice 9): its subtotal includes the tax only
   * when "inclusive"; read from the amounts when not recorded.
   */
  taxDisplayMode: "inclusive" | "exclusive" | null;
  taxRate?: string | null;
  discountAmount?: string | null;
  promoCodeSnapshot?: { code: string } | null;
  deliveryFee?: string | null;
  depositAmount: string;
}
export const ReservationItemsCard = ({
  reservation,
  startDate,
  endDate,
  storeTimezone,
  durationDays,
  durationHours,
  currency,
  rental,
  insuredProductIds,
  renderUnitAssignment,
  renderLineReturns,
  headerAction,
}: {
  reservation: ReservationItemsDisplay;
  startDate: Date;
  endDate: Date;
  storeTimezone?: string;
  durationDays: number;
  durationHours: number;
  currency: string;
  rental: number;
  insuredProductIds: ReadonlySet<string>;
  renderUnitAssignment?: (item: ReservationDisplayItem) => ReactNode;
  /** A line's partial returns, beneath its units. */
  renderLineReturns?: (item: ReservationDisplayItem) => ReactNode;
  /** An action beside the card's title (the partial return). */
  headerAction?: ReactNode;
}) => {
  const t = useTranslations("dashboard.reservations");
  const tCommon = useTranslations("common");
  const { intl: formatLocale } = useFormatLocale();
  // The rows add up from top to bottom: the tax a total includes comes beneath it.
  const totals = getReservationTotalsRows(
    toReservationTotalsAmounts({ ...reservation, totalAmount: rental }),
  );
  // No rate named when the amounts do not bear the reservation's out.
  const taxRate = totals.taxRate === null ? null : formatNumber(totals.taxRate, 2, formatLocale);
  const labels: Record<ReservationTotalsRowKind, ReactNode> = {
    itemsSubtotal:
      totals.mode === "exclusive"
        ? t("subtotalExclTax")
        : totals.mode === "inclusive"
          ? t("subtotalInclTax")
          : t("subtotalRental"),
    discount: (
      <span className="flex items-center gap-1.5">
        <Tag className="h-3.5 w-3.5" />
        {t("promoDiscount")}
        {reservation.promoCodeSnapshot && (
          <Badge variant="success" className="ml-1 text-xs">
            {reservation.promoCodeSnapshot.code}
          </Badge>
        )}
      </span>
    ),
    deliveryFee: (
      <span className="flex items-center gap-1.5">
        <Truck className="h-3.5 w-3.5" />
        {t("deliveryFeeLabel")}
      </span>
    ),
    totalExclTax: t("totalExclTax"),
    tax: taxRate === null ? t("taxLineNoRate") : t("taxLine", { rate: taxRate }),
    total: totals.mode === "untaxed" ? t("totalAmount") : t("totalInclTax"),
    includedExclTax: t("includedExclTax"),
    includedTax: taxRate === null ? t("includedTaxNoRate") : t("includedTax", { rate: taxRate }),
    deposit: t("totalDeposit"),
  };
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <Package className="h-4 w-4" />
          {t("items")}
        </CardTitle>
        {headerAction && <CardAction>{headerAction}</CardAction>}
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-start gap-3 p-3 rounded-lg bg-muted/50 text-sm">
          <Calendar className="h-4 w-4 mt-0.5 text-muted-foreground shrink-0" />
          <div className="flex items-center gap-x-2 gap-y-1 flex-wrap min-w-0">
            <span>{formatStoreDate(startDate, storeTimezone, "SHORT_DATETIME", formatLocale)}</span>
            <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
            <span>{formatStoreDate(endDate, storeTimezone, "SHORT_DATETIME", formatLocale)}</span>
            <span className="text-muted-foreground">
              ({durationDays > 0 && tCommon("days", { count: durationDays })}
              {durationDays > 0 && durationHours > 0 && ` ${tCommon("and")} `}
              {durationHours > 0 && tCommon("hours", { count: durationHours })})
            </span>
          </div>
        </div>

        <div className="border rounded-lg overflow-x-auto">
          <Table className="min-w-[520px]">
            <TableHeader>
              <TableRow className="bg-muted/30">
                <TableHead>{t("productName")}</TableHead>
                <TableHead className="text-center w-20">{t("productQty")}</TableHead>
                <TableHead className="text-right w-28">{t("productUnitPrice")}</TableHead>
                <TableHead className="text-right w-28">{t("productTotal")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(reservation.items || []).map((item) => {
                const itemProductId = typeof item.productId === "string" ? item.productId : null;
                const isTulipInsured =
                  itemProductId !== null && insuredProductIds.has(itemProductId);
                const returned = returnedSummary(item);
                const lineAttributes = describeLineAttributes({
                  selectedAttributes:
                    item.selectedAttributes || item.productSnapshot?.selectedAttributes,
                  combinationKey: item.combinationKey,
                  axes: item.product?.bookingAttributeAxes,
                  trackUnits: item.product?.trackUnits,
                });

                return (
                  <TableRow key={item.id}>
                    <TableCell className="font-medium">
                      <div>
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            {item.productId ? (
                              <Link
                                href={`/dashboard/products/${item.productId}`}
                                target="_blank"
                                className="hover:underline"
                              >
                                {item.productSnapshot?.name || item.product?.name}
                              </Link>
                            ) : (
                              <span>{item.productSnapshot?.name || item.product?.name}</span>
                            )}
                            {isTulipInsured && (
                              <Badge variant="success" className="">
                                <ShieldSolidIcon className="mr-1 h-3 w-3" />
                                {t("tulipInsuredBadge")}
                              </Badge>
                            )}
                          </div>
                          {lineAttributes.length > 0 && (
                            <div className="flex flex-wrap gap-1">
                              {lineAttributes.map((attribute) => (
                                <Badge
                                  key={`${item.id}-${attribute.key}`}
                                  variant="expired"
                                  className="text-xs"
                                >
                                  {attribute.label}: {attribute.value ?? t("openChoice")}
                                </Badge>
                              ))}
                            </div>
                          )}
                        </div>

                        {renderUnitAssignment?.(item)}
                        {renderLineReturns?.(item)}
                      </div>
                    </TableCell>
                    <TableCell className="text-center align-top pt-4">
                      <span>{item.quantity}</span>
                      {returned && (
                        <span className="text-muted-foreground mt-1 block text-xs whitespace-nowrap">
                          {t("partialReturn.returnedCount", returned)}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-right text-muted-foreground align-top pt-4">
                      {formatCurrency(parseFloat(item.unitPrice), currency, formatLocale)}
                    </TableCell>
                    <TableCell className="text-right font-medium align-top pt-4">
                      {formatCurrency(parseFloat(item.totalPrice), currency, formatLocale)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>

        {/* Pricing summary */}
        <div className="flex justify-end pt-4">
          <div className="w-full sm:w-64 space-y-2 text-sm">
            {totals.rows.map((row) => (
              <div key={row.kind} className={ROW_CLASS_NAMES[row.kind]}>
                <span>{labels[row.kind]}</span>
                <span>{formatCurrency(row.amount, currency, formatLocale)}</span>
              </div>
            ))}
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

const ROW_CLASS_NAMES: Record<ReservationTotalsRowKind, string> = {
  itemsSubtotal: "flex justify-between text-muted-foreground",
  discount: "flex justify-between text-green-600",
  deliveryFee: "flex justify-between text-muted-foreground",
  totalExclTax: "flex justify-between border-t pt-2",
  tax: "flex justify-between text-muted-foreground",
  total: "flex justify-between border-t pt-2 font-semibold",
  // What the total includes, beneath it and quieter, so nobody adds it again.
  includedExclTax: "flex justify-between pl-3 text-xs text-muted-foreground",
  includedTax: "flex justify-between pl-3 text-xs text-muted-foreground",
  deposit: "flex justify-between pt-2 text-muted-foreground",
};
