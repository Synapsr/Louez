"use client";

import { Fragment, type ReactNode, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { ChevronRight, PenLine, Pencil } from "lucide-react";

import type { ReservationReturn } from "@louez/api/contracts/reservations";
import type { ReservationItemDetailsView } from "@louez/api/services/customer-fields-online";
import type { BookingAttributeAxis } from "@louez/types";
import {
  Badge,
  Button,
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@louez/ui";
import { IconTile } from "@louez/ui/components/icon-tile";
import { ShieldSolidIcon } from "@louez/ui/icons";
import {
  cn,
  describeLineAttributes,
  formatCurrency,
  formatNumber,
  isReservationItemInsured,
} from "@louez/utils";

import { CustomerFieldValue } from "@/components/dashboard/customers/customer-field-value";
import { ProductImage } from "@/components/product/product-image";
import { useBillingNoteLabel } from "@/hooks/use-billing-note-label";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { getRecordedBilledMinutes } from "@/lib/reservations/util.billed-duration";
import { formatStoreDate } from "@/lib/utils/store-date";
import {
  getReservationTotalsRows,
  isFreeDeliveryRow,
  toReservationTotalsAmounts,
  type ReservationTotalsRowKind,
} from "@/lib/reservations/util.reservation-totals-rows";

import { getLineOriginalTotal } from "./util.line-savings";
import { returnedSummary } from "./util.partial-returns";
import { getItemDetailRows } from "./util.reservation-item-details";

export interface ReservationDisplayItem {
  id: string;
  productId?: string | null;
  isCustomItem?: boolean;
  tulipInsured?: boolean | null;
  quantity: number;
  unitPrice: string;
  totalPrice: string;
  selectedAttributes?: Record<string, string> | null;
  /** How the line was priced, as recorded: read for the billed length only. */
  pricingBreakdown?: Record<string, unknown> | null;
  /** The exact combination booked; null when the line left a choice open. */
  combinationKey?: string | null;
  productSnapshot?: {
    name?: string;
    selectedAttributes?: Record<string, string> | null;
    images?: string[] | null;
  } | null;
  product?: {
    name: string;
    bookingAttributeAxes?: BookingAttributeAxis[] | null;
    trackUnits?: boolean | null;
    basePeriodMinutes?: number | null;
    images?: string[] | null;
  } | null;
  assignedUnits?: { productUnitId: string | null; identifierSnapshot?: string | null }[];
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
  /** The days billed when the pickup day is not (`getReservation`); null otherwise. */
  billedPeriod?: { start: Date | string; end: Date | string; days: number; timezone: string } | null;
}

/** The counter's "Rental total ›" opens the breakdown it scrolls to. */
export const OPEN_PRICE_BREAKDOWN_EVENT = "reservation:open-price-breakdown";

/** Where the rows sit on screen; the reading order stays the one they add up in. */
const ROW_CLASS_NAMES: Record<ReservationTotalsRowKind, string> = {
  itemsSubtotal: "text-muted-foreground",
  discount: "text-success",
  deliveryFee: "text-muted-foreground",
  totalExclTax: "order-1",
  tax: "order-1 text-muted-foreground",
  // What the total includes, quieter, so nobody adds it again.
  includedExclTax: "order-1 text-body-s text-muted-foreground",
  includedTax: "order-1 text-body-s text-muted-foreground",
  total: "order-1 font-medium",
  // Held, never in the total: after it, set apart.
  deposit: "order-2 mt-s edge-t-s border-border pt-s text-muted-foreground",
};

/**
 * The reservation's lines, read at the counter: each with its photo, what was
 * booked, its units (the pencil assigns them), what came back in part and the
 * customer's details per unit; then the preparation and the price breakdown,
 * the deposit after the total, never in it.
 */
export const ReservationItemsCard = ({
  reservation,
  startDate,
  endDate,
  durationDays,
  durationHours,
  currency,
  rental,
  insuredProductIds,
  renderUnitAssignment,
  renderLineReturns,
  unitEditorItemId,
  onUnitEditorChange,
  onUnitEditorIntent,
  itemDetails = [],
  headerAction,
  footer,
}: {
  reservation: ReservationItemsDisplay;
  startDate: Date;
  endDate: Date;
  durationDays: number;
  durationHours: number;
  currency: string;
  rental: number;
  insuredProductIds: ReadonlySet<string>;
  /** A tracked line's unit assignment, shown once its pencil opens it. */
  renderUnitAssignment?: (item: ReservationDisplayItem) => ReactNode;
  /** A line's partial returns, beneath its units. */
  renderLineReturns?: (item: ReservationDisplayItem) => ReactNode;
  /** The line whose units are being assigned (the counter's "Reassign" opens it too). */
  unitEditorItemId?: string | null;
  onUnitEditorChange?: (itemId: string | null) => void;
  /** The pencil is about to be pressed (hover, focus, touch): its units can load ahead. */
  onUnitEditorIntent?: (itemId: string) => void;
  /** "Détails de la location", per rented unit. */
  itemDetails?: readonly ReservationItemDetailsView[];
  /** An action beside the title (edit the details). */
  headerAction?: ReactNode;
  /** Under the lines, above the breakdown (the preparation). */
  footer?: ReactNode;
}) => {
  const t = useTranslations("dashboard.reservations");
  const tForm = useTranslations("dashboard.reservations.manualForm");
  const tDetails = useTranslations("dashboard.reservationDetails.itemDetails");
  const tCommon = useTranslations("common");
  const { intl: formatLocale } = useFormatLocale();
  const money = (amount: number) => formatCurrency(amount, currency, formatLocale);
  const [ownEditor, setOwnEditor] = useState<string | null>(null);
  const editorItemId = unitEditorItemId === undefined ? ownEditor : unitEditorItemId;
  const setEditorItemId = onUnitEditorChange ?? setOwnEditor;
  const [breakdownOpen, setBreakdownOpen] = useState(false);

  useEffect(() => {
    const open = () => setBreakdownOpen(true);
    window.addEventListener(OPEN_PRICE_BREAKDOWN_EVENT, open);
    return () => window.removeEventListener(OPEN_PRICE_BREAKDOWN_EVENT, open);
  }, []);

  const items = reservation.items ?? [];
  const units = items.reduce((sum, item) => sum + item.quantity, 0);
  // Savings read as at creation: the price before them, then what they took.
  const totalSavings = items.reduce((sum, item) => {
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
      <span className="flex flex-wrap items-center gap-x-s gap-y-xxs">
        {/* The discount typed at creation keeps its name; "Réduction promo" is a code's. */}
        {reservation.promoCodeSnapshot ? t("promoDiscount") : t("manualForm.globalDiscount.label")}
        {reservation.promoCodeSnapshot && (
          // The code used is a fact, not a state: stone, in the data face.
          <span className="corner-xs bg-muted px-xs font-data text-body-xs text-foreground">
            {reservation.promoCodeSnapshot.code}
          </span>
        )}
      </span>
    ),
    deliveryFee: t("deliveryFeeLabel"),
    totalExclTax: t("totalExclTax"),
    tax: taxRate === null ? t("taxLineNoRate") : t("taxLine", { rate: taxRate }),
    total: totals.mode === "untaxed" ? t("totalAmount") : t("totalInclTax"),
    includedExclTax: t("includedExclTax"),
    includedTax: taxRate === null ? t("includedTaxNoRate") : t("includedTax", { rate: taxRate }),
    deposit: t("totalDeposit"),
  };
  const detailRows = getItemDetailRows(itemDetails);
  const billedPeriod = reservation.billedPeriod;
  // The billed period ends at midnight after the return day: its last instant is that day.
  const billedPeriodLabel = billedPeriod
    ? t("pickupDayUnbilledBilled", {
        start: formatStoreDate(
          billedPeriod.start,
          billedPeriod.timezone,
          "WEEKDAY_DATE",
          formatLocale,
        ),
        end: formatStoreDate(
          new Date(new Date(billedPeriod.end).getTime() - 1),
          billedPeriod.timezone,
          "WEEKDAY_DATE",
          formatLocale,
        ),
        days: billedPeriod.days,
      })
    : null;

  return (
    <section
      id="items"
      data-reading-section
      className="min-w-0 scroll-mt-[calc(var(--space-xxl)*3)] edge-t-s border-border pt-xxl first:edge-t-none first:pt-zero"
    >
      <div className="mb-l flex min-h-8 items-center justify-between gap-m">
        <h2 className="text-body-l font-medium">
          {t("items")}{" "}
          <span className="font-regular text-muted-foreground">
            · {t("counter.items.units", { count: units })}
          </span>
        </h2>
        {headerAction}
      </div>
      {billedPeriodLabel ? (
        <p
          className="-mt-s mb-l text-body-s text-muted-foreground"
          data-attr="reservation-billed-period"
        >
          {billedPeriodLabel}
        </p>
      ) : null}

      <ul className="flex flex-col">
        {items.map((item) => {
          const name = item.productSnapshot?.name || item.product?.name || "";
          const productId = typeof item.productId === "string" ? item.productId : null;
          const insured = isReservationItemInsured(item, insuredProductIds);
          const attributes = describeLineAttributes({
            selectedAttributes: item.selectedAttributes || item.productSnapshot?.selectedAttributes,
            combinationKey: item.combinationKey,
            axes: item.product?.bookingAttributeAxes,
            trackUnits: item.product?.trackUnits,
          });
          const returned = returnedSummary(item);
          const lineOriginal = getLineOriginalTotal(item);
          // "9 hours billed 1 day", when the recorded line says so.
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
          // A product deleted since keeps its units on the line, read only.
          const assigned = (item.assignedUnits ?? []).filter((unit) => unit.identifierSnapshot);
          const tracks = Boolean(item.product?.trackUnits) || assigned.length > 0;
          const unitAssignment = renderUnitAssignment?.(item);
          const editing = editorItemId === item.id && Boolean(unitAssignment);
          const lineReturns = renderLineReturns?.(item);
          const details = detailRows.filter((row) => row.key.startsWith(`${item.id}:`));
          const image = item.product?.images?.[0] ?? item.productSnapshot?.images?.[0];

          return (
            <li
              key={item.id}
              id={`item-${item.id}`}
              className="flex scroll-mt-[calc(var(--space-xxl)*3)] items-start gap-l edge-t-s border-border py-l first:edge-t-none first:pt-zero"
            >
              {productId ? (
                <ProductImage
                  src={image}
                  alt=""
                  sizes="64px"
                  containerClassName="h-9 shrink-0 corner-s"
                />
              ) : (
                <IconTile size="lg" tone="muted">
                  <PenLine className="size-4" />
                </IconTile>
              )}
              <div className="flex min-w-0 flex-1 flex-col gap-xxs">
                <div className="flex items-baseline gap-l">
                  <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-s gap-y-xxs">
                    {productId ? (
                      <Link
                        href={`/dashboard/products/${productId}`}
                        // A new tab: the counter stays where it was.
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-w-0 truncate text-body-m font-medium hover:underline"
                      >
                        {name}
                      </Link>
                    ) : (
                      <span className="min-w-0 truncate text-body-m font-medium">{name}</span>
                    )}
                    {insured ? (
                      <Badge variant="success" size="xs">
                        <ShieldSolidIcon className="size-3" />
                        {t("tulipInsuredBadge")}
                      </Badge>
                    ) : null}
                  </span>
                  <span className="flex shrink-0 items-baseline gap-s tabular-nums">
                    {lineOriginal !== null ? (
                      <span className="text-body-s text-muted-foreground line-through">
                        {money(lineOriginal)}
                      </span>
                    ) : null}
                    <span className="text-body-m font-medium">
                      {money(parseFloat(item.totalPrice))}
                    </span>
                  </span>
                </div>
                <span className="text-body-s text-muted-foreground tabular-nums">
                  {item.quantity} × <span>{money(parseFloat(item.unitPrice))}</span>
                  {attributes.map((attribute) => (
                    <Fragment key={attribute.key}>
                      {" · "}
                      {attribute.label}: {attribute.value ?? t("openChoice")}
                    </Fragment>
                  ))}
                  {returned ? <> · {t("partialReturn.returnedCount", returned)}</> : null}
                </span>
                {billingNote ? (
                  <span className="text-body-s text-muted-foreground">{billingNote}</span>
                ) : null}
                {tracks ? (
                  <span className="flex min-h-6 items-center gap-xs text-body-s">
                    <span
                      className={cn("font-data", assigned.length === 0 && "text-muted-foreground")}
                    >
                      {assigned.length > 0
                        ? assigned.map((unit) => unit.identifierSnapshot).join(" · ")
                        : t("counter.items.noUnit")}
                    </span>
                    {assigned.length > 0 && assigned.length < item.quantity ? (
                      <span className="text-muted-foreground">
                        ·{" "}
                        {t("counter.items.unitsOf", {
                          assigned: assigned.length,
                          total: item.quantity,
                        })}
                      </span>
                    ) : null}
                    {unitAssignment ? (
                      <UnitsToggle
                        label={t("unitAssignment.assignUnits")}
                        pressed={editing}
                        onClick={() => setEditorItemId(editing ? null : item.id)}
                        onIntent={() => onUnitEditorIntent?.(item.id)}
                      />
                    ) : null}
                  </span>
                ) : null}
                {editing ? unitAssignment : null}
                {details.map((row) => (
                  <span key={row.key} className="text-body-s text-muted-foreground">
                    {[row.position, row.participantName].filter(Boolean).join(" · ")}
                    {row.entries.map(({ field, value }, index) => (
                      <Fragment key={field.id}>
                        {index > 0 || row.position || row.participantName ? " · " : ""}
                        {field.label}{" "}
                        {value === null ? (
                          <span className="text-warning">{tDetails("incomplete")}</span>
                        ) : (
                          <span className="text-foreground">
                            <CustomerFieldValue definition={field} value={value} />
                          </span>
                        )}
                      </Fragment>
                    ))}
                  </span>
                ))}
                {lineReturns}
              </div>
            </li>
          );
        })}
      </ul>

      {footer}

      <Collapsible open={breakdownOpen} onOpenChange={setBreakdownOpen}>
        <div
          id="price-breakdown"
          className="scroll-mt-[calc(var(--space-xxl)*3)] edge-t-s border-border pt-[calc(var(--space-l)+var(--space-m))]"
        >
          {/* Equal padding all round, cancelled by margin: the text lines up with
              the rows above, the hover and the ring stay inside the row, and the
              box sits 12px from the divider above and from the section's below
              (the page's 24px gap, less the 12px the bottom margin takes back). */}
          <CollapsibleTrigger
            data-attr="reservation-detail.toggle-price-breakdown"
            className="relative -mx-m -mt-m -mb-l flex w-[calc(100%+var(--space-m)*2)] items-center gap-m corner-s p-m text-start outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          >
            <ChevronRight
              aria-hidden
              className={cn(
                "size-3.5 shrink-0 text-muted-foreground transition-transform",
                breakdownOpen && "rotate-90",
              )}
            />
            <span className="flex-1 text-body-m">{t("counter.items.priceBreakdown")}</span>
            <span className="text-body-m font-heavy tabular-nums">{money(rental)}</span>
          </CollapsibleTrigger>
          {/* Rendered closed too: the totals are the page's, readers find them. */}
          <CollapsiblePanel keepMounted>
            {/* The totals as everywhere: one list, label left and amount right,
                the total last of what adds up, the deposit after it, apart. */}
            <dl className="flex flex-col gap-xxs ps-[calc(0.875rem+var(--space-m))] pt-l text-body-m">
              {totalSavings >= 0.01 ? (
                <>
                  <div className="flex justify-between gap-l py-xxs text-muted-foreground">
                    <dt>{tForm("originalPrice")}</dt>
                    <dd className="whitespace-nowrap tabular-nums">
                      {money(parseFloat(reservation.subtotalAmount) + totalSavings)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-l py-xxs text-success">
                    <dt>{tForm("totalSavings")}</dt>
                    <dd className="whitespace-nowrap tabular-nums">-{money(totalSavings)}</dd>
                  </div>
                </>
              ) : null}
              {totals.rows.map((row) => (
                <div
                  key={row.kind}
                  className={cn("flex justify-between gap-l py-xxs", ROW_CLASS_NAMES[row.kind])}
                >
                  <dt className="min-w-0">{labels[row.kind]}</dt>
                  {/* An amount never breaks, its sign kept on its figure. */}
                  <dd
                    className={cn(
                      "whitespace-nowrap tabular-nums",
                      row.kind === "total" && "font-heavy",
                    )}
                  >
                    {isFreeDeliveryRow(row) ? t("manualForm.free") : money(row.amount)}
                  </dd>
                </div>
              ))}
            </dl>
          </CollapsiblePanel>
        </div>
      </Collapsible>
    </section>
  );
};

/** The pencil that opens a line's unit assignment: an icon button names itself. */
const UnitsToggle = ({
  label,
  pressed,
  onClick,
  onIntent,
}: {
  label: string;
  pressed: boolean;
  onClick: () => void;
  onIntent: () => void;
}) => (
  <Tooltip>
    <TooltipTrigger
      render={
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          aria-pressed={pressed}
          data-attr="reservation-detail.assign-units"
          className="-my-xs size-6"
          onClick={onClick}
          onPointerEnter={onIntent}
          onFocus={onIntent}
        />
      }
    >
      <Pencil className="size-3" />
    </TooltipTrigger>
    <TooltipContent>{label}</TooltipContent>
  </Tooltip>
);
