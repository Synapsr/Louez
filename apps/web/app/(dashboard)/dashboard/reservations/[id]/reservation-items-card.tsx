"use client";
import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { Package, PenLine, Tag, Truck } from "lucide-react";
import { Badge, Card, CardContent, CardHeader, CardTitle } from "@louez/ui";
import { ShieldSolidIcon } from "@louez/ui/icons";
import type { BookingAttributeAxis } from "@louez/types";
import { formatCurrency, formatNumber } from "@louez/utils";
import { RentalPeriodTimeline } from "@/components/dashboard/rental-period-timeline";
import { ProductImage } from "@/components/product/product-image";
import { useBillingNoteLabel } from "@/hooks/use-billing-note-label";

import { getLineOriginalTotal } from "./util.line-savings";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { getRecordedBilledMinutes } from "@/lib/reservations/util.billed-duration";
import { describeLineAttributes } from "@/lib/reservations/util.line-attributes";
import { subtotalInclTaxOf } from "@/lib/reservations/util.subtotal-incl-tax";

export interface ReservationDisplayItem {
  id: string;
  productId?: string | null;
  quantity: number;
  unitPrice: string;
  totalPrice: string;
  selectedAttributes?: Record<string, string> | null;
  /** How the line was priced, as recorded: read for the billed length only. */
  pricingBreakdown?: Record<string, unknown> | null;
  /** The exact combination booked; null when the line left a choice open. */
  combinationKey?: string | null;
  productSnapshot?: { name?: string; selectedAttributes?: Record<string, string> | null } | null;
  product?: {
    name: string;
    bookingAttributeAxes?: BookingAttributeAxis[] | null;
    trackUnits?: boolean | null;
    basePeriodMinutes?: number | null;
    images?: string[] | null;
  } | null;
  assignedUnits?: { productUnitId: string }[];
}
export interface ReservationItemsDisplay {
  items?: ReservationDisplayItem[];
  taxAmount?: string | null;
  subtotalExclTax?: string | null;
  subtotalAmount: string;
  /** How its prices were given (slice 9): its subtotal includes the tax only when "inclusive". */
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
}) => {
  const t = useTranslations("dashboard.reservations");
  const tForm = useTranslations("dashboard.reservations.manualForm");
  const tCommon = useTranslations("common");
  const { intl: formatLocale } = useFormatLocale();
  const subtotalInclTax = subtotalInclTaxOf(reservation);
  // Savings read as at creation: the price before them, then what they took.
  const totalSavings = (reservation.items || []).reduce((sum, item) => {
    const original = getLineOriginalTotal(item);
    return original === null ? sum : sum + original - parseFloat(item.totalPrice);
  }, 0);
  const formatBillingNote = useBillingNoteLabel();
  const durationLabel = [
    durationDays > 0 && tCommon("days", { count: durationDays }),
    durationHours > 0 && tCommon("hours", { count: durationHours }),
  ]
    .filter(Boolean)
    .join(` ${tCommon("and")} `);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <Package className="h-4 w-4" />
          {t("items")}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {/* The period as it reads when creating and editing. */}
        <RentalPeriodTimeline startDate={startDate} endDate={endDate} timezone={storeTimezone} />

        {/* One list, hairlines between items: no table framed inside the card.
            The columns follow the card's own width, not the viewport's. */}
        <div className="@container">
          <div
            aria-hidden
            className="hidden @lg:grid grid-cols-[minmax(0,1fr)_4rem_7rem_7rem] gap-x-4 border-b pb-2 text-xs font-medium text-muted-foreground"
          >
            <span>{t("productName")}</span>
            <span className="text-center">{t("productQty")}</span>
            <span className="text-right">{t("productUnitPrice")}</span>
            <span className="text-right">{t("productTotal")}</span>
          </div>
          <ul className="divide-y">
            {(reservation.items || []).map((item) => {
              const itemProductId = typeof item.productId === "string" ? item.productId : null;
              const isTulipInsured = itemProductId !== null && insuredProductIds.has(itemProductId);
              const lineAttributes = describeLineAttributes({
                selectedAttributes:
                  item.selectedAttributes || item.productSnapshot?.selectedAttributes,
                combinationKey: item.combinationKey,
                axes: item.product?.bookingAttributeAxes,
                trackUnits: item.product?.trackUnits,
              });
              const unitPrice = formatCurrency(parseFloat(item.unitPrice), currency, formatLocale);
              const unitAssignment = renderUnitAssignment?.(item);
              const lineOriginal = getLineOriginalTotal(item);
              const linePercent =
                lineOriginal === null
                  ? null
                  : Math.floor(((lineOriginal - parseFloat(item.totalPrice)) / lineOriginal) * 100);
              // "2 jours et 20 heures facturés 3 jours", when the recorded line says so.
              const billedMinutes = getRecordedBilledMinutes({
                breakdown: item.pricingBreakdown,
                basePeriodMinutes: item.product?.basePeriodMinutes,
                startDate,
                endDate,
              });
              const [billingNote] = formatBillingNote(
                billedMinutes === null ? null : { detail: null, billedMinutes },
                durationLabel,
              );

              return (
                <li
                  key={item.id}
                  className="grid grid-cols-[minmax(0,1fr)_auto] @lg:grid-cols-[minmax(0,1fr)_4rem_7rem_7rem] gap-x-4 gap-y-1 py-3.5 text-sm"
                >
                  <div className="flex min-w-0 items-start gap-3">
                  {/* A thumbnail, as in the basket and the quote's recap. */}
                  {item.productId ? (
                    <ProductImage
                      src={item.product?.images?.[0]}
                      alt={item.productSnapshot?.name || item.product?.name || ""}
                      sizes="40px"
                      containerClassName="aspect-square size-10 shrink-0 rounded-md"
                    />
                  ) : (
                    <span className="bg-muted text-muted-foreground flex size-10 shrink-0 items-center justify-center rounded-md">
                      <PenLine className="size-4" />
                    </span>
                  )}
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 font-medium">
                      {item.productId ? (
                        <Link
                          href={`/dashboard/products/${item.productId}`}
                          target="_blank"
                          className="hover:underline max-sm:inline-flex max-sm:min-h-6 max-sm:items-center"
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
                    {billingNote && <p className="text-xs text-muted-foreground">{billingNote}</p>}
                    {/* Narrow card: quantity and unit price under the name. */}
                    <p className="@lg:hidden text-xs text-muted-foreground tabular-nums">
                      {item.quantity} × {unitPrice}
                    </p>
                  </div>
                  </div>
                  <span className="hidden @lg:block text-center tabular-nums">{item.quantity}</span>
                  <span className="hidden @lg:block text-right text-muted-foreground tabular-nums">
                    {unitPrice}/u
                  </span>
                  {/* The price it had and its saving above the price it has, as in
                      the basket. */}
                  <span className="flex flex-col items-end tabular-nums">
                    {lineOriginal !== null && (
                      <span className="flex items-center gap-1.5">
                        {linePercent !== null && linePercent >= 1 && (
                          <Badge variant="success" className="text-xs">
                            -{linePercent}%
                          </Badge>
                        )}
                        <span className="text-xs text-muted-foreground line-through">
                          {formatCurrency(lineOriginal, currency, formatLocale)}
                        </span>
                      </span>
                    )}
                    <span className="font-medium">
                      {formatCurrency(parseFloat(item.totalPrice), currency, formatLocale)}
                    </span>
                  </span>
                  {unitAssignment && <div className="col-span-full">{unitAssignment}</div>}
                </li>
              );
            })}
          </ul>
        </div>

        {/* Pricing summary */}
        <div className="flex justify-end border-t pt-4">
          <div className="w-full sm:w-64 space-y-2 text-sm">
            {totalSavings >= 0.01 && (
              <>
                <div className="flex justify-between text-muted-foreground">
                  <span>{tForm("originalPrice")}</span>
                  <span className="tabular-nums">
                    {formatCurrency(
                      parseFloat(reservation.subtotalAmount) + totalSavings,
                      currency,
                      formatLocale,
                    )}
                  </span>
                </div>
                <div className="flex justify-between text-badge-success-foreground">
                  <span>{tForm("totalSavings")}</span>
                  <span className="tabular-nums">
                    -{formatCurrency(totalSavings, currency, formatLocale)}
                  </span>
                </div>
              </>
            )}
            {reservation.taxAmount && parseFloat(reservation.taxAmount) > 0 ? (
              <>
                <div className="flex justify-between text-muted-foreground">
                  <span>{t("subtotalExclTax")}</span>
                  <span>
                    {formatCurrency(
                      parseFloat(reservation.subtotalExclTax || reservation.subtotalAmount),
                      currency,
                      formatLocale,
                    )}
                  </span>
                </div>
                <div className="flex justify-between text-muted-foreground">
                  <span>
                    {t("taxLine", {
                      rate: formatNumber(parseFloat(reservation.taxRate || "0"), 2, formatLocale),
                    })}
                  </span>
                  <span>
                    {formatCurrency(parseFloat(reservation.taxAmount), currency, formatLocale)}
                  </span>
                </div>
                {subtotalInclTax !== null && (
                  <div className="flex justify-between">
                    <span>{t("subtotalInclTax")}</span>
                    <span className="font-medium">
                      {formatCurrency(subtotalInclTax, currency, formatLocale)}
                    </span>
                  </div>
                )}
              </>
            ) : (
              <div className="flex justify-between">
                <span className="text-muted-foreground">{t("subtotalRental")}</span>
                <span className="font-medium">
                  {formatCurrency(parseFloat(reservation.subtotalAmount), currency, formatLocale)}
                </span>
              </div>
            )}

            {reservation.discountAmount && parseFloat(reservation.discountAmount) > 0 && (
              <div className="flex justify-between text-badge-success-foreground">
                <span className="flex items-center gap-1.5">
                  <Tag className="h-3.5 w-3.5" />
                  {/* The discount typed at creation keeps its name; "Réduction promo" is a code's. */}
                  {reservation.promoCodeSnapshot
                    ? t("promoDiscount")
                    : t("manualForm.globalDiscount.label")}
                  {reservation.promoCodeSnapshot && (
                    <Badge variant="success" className="ml-1 text-xs">
                      {reservation.promoCodeSnapshot.code}
                    </Badge>
                  )}
                </span>
                <span>
                  -{formatCurrency(parseFloat(reservation.discountAmount), currency, formatLocale)}
                </span>
              </div>
            )}

            {reservation.deliveryFee && parseFloat(reservation.deliveryFee) > 0 && (
              <div className="flex justify-between text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <Truck className="h-3.5 w-3.5" />
                  {t("deliveryFeeLabel")}
                </span>
                <span>
                  {formatCurrency(parseFloat(reservation.deliveryFee), currency, formatLocale)}
                </span>
              </div>
            )}

            <div className="flex justify-between border-t pt-2 font-semibold">
              <span>{t("totalAmount")}</span>
              <span>{formatCurrency(rental, currency, formatLocale)}</span>
            </div>

            {parseFloat(reservation.depositAmount) > 0 && (
              <div className="flex justify-between text-muted-foreground">
                <span>{t("totalDeposit")}</span>
                <span>
                  {formatCurrency(parseFloat(reservation.depositAmount), currency, formatLocale)}
                </span>
              </div>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
};
