"use client";

import { ShieldSolidIcon } from "@louez/ui/icons";

import { useState } from "react";

import { Info, Plus } from "lucide-react";
import { useTranslations } from "next-intl";

import type { PricingMode } from "@louez/types";
import { Badge, Button, Popover, PopoverContent, PopoverTrigger } from "@louez/ui";
import type { StockQuantityLimit } from "@louez/utils";
import { cn, formatCurrency, minutesToPriceDuration } from "@louez/utils";

import { ProductImage } from "@/components/product/product-image";
import { useStoreTimezone } from "@/contexts/store-context";
import { useBillingNoteLabel } from "@/hooks/use-billing-note-label";
import { getLineBillingNote } from "@/lib/reservations/util.billed-duration";

import type { PeriodAvailability } from "../hooks/use-new-reservation-warnings";
import type { Product, ProductPricingDetails, SelectedProduct } from "../types";
import {
  buildProductCombinations,
  getAxisValueOptions,
  getLineQuantityConstraints,
} from "../utils/variant-lines";
import { DiscountLink, NewReservationProductLineRow } from "./new-reservation-product-line-row";

interface NewReservationProductCardProps {
  product: Product;
  productLines: SelectedProduct[];
  periodAvailability: PeriodAvailability;
  hasSelectedPeriod: boolean;
  startDate: Date | undefined;
  endDate: Date | undefined;
  /** The rental's own length in words, for "2 jours, 20 heures facturés 1 semaine". */
  durationLabel: string;
  addProduct: (productId: string) => void;
  updateQuantity: (lineId: string, delta: number) => void;
  updateSelectedAttributes: (lineId: string, axisKey: string, value: string | undefined) => void;
  removeSelectedProductLine: (lineId: string) => void;
  openPriceOverrideDialog: (
    lines: Array<{ lineId: string; calculatedPrice: number }>,
    pricingMode: PricingMode,
    duration: number,
    quantity: number,
    pricingNote?: string,
  ) => void;
  getProductPricingDetails: (
    product: Product,
    selectedItem?: SelectedProduct,
  ) => ProductPricingDetails;
}

// "Pointure" reads "pointure" inside a sentence; an acronym ("EU") stays as is.
const lowerFirst = (label: string) =>
  label.length > 1 && label[1] === label[1].toLocaleLowerCase()
    ? label[0].toLocaleLowerCase() + label.slice(1)
    : label;

/**
 * A product on the reservation: what it costs in all and how that price is
 * reached under its name, then one row per line (one size, one quantity).
 */
export const NewReservationProductCard = ({
  product,
  productLines,
  periodAvailability,
  hasSelectedPeriod,
  startDate,
  endDate,
  durationLabel,
  addProduct,
  updateQuantity,
  updateSelectedAttributes,
  removeSelectedProductLine,
  openPriceOverrideDialog,
  getProductPricingDetails,
}: NewReservationProductCardProps) => {
  const t = useTranslations("dashboard.reservations.manualForm");
  const tCommon = useTranslations("common");
  const tProductForm = useTranslations("dashboard.products.form");
  const timezone = useStoreTimezone();
  const formatBillingNote = useBillingNoteLabel();
  // The line whose + was pressed past its stock: the limit is said there, once.
  const [limitLineId, setLimitLineId] = useState<string | null>(null);

  const selectedQuantity = productLines.reduce((sum, line) => sum + line.quantity, 0);
  const productReservedQuantity = periodAvailability.reservedByProduct.get(product.id) || 0;
  const periodProductAvailability = periodAvailability.productsById.get(product.id);
  const productCombinations = buildProductCombinations(
    product,
    periodAvailability.reservedByProductCombination,
    hasSelectedPeriod,
    periodProductAvailability,
  );
  const productCapacity: StockQuantityLimit = product.trackUnits
    ? (periodProductAvailability?.availableQuantity ??
      productCombinations.reduce(
        (sum, combination) => sum + Math.max(0, combination.availableQuantity || 0),
        0,
      ))
    : product.stockKind === "untracked"
      ? null
      : (periodProductAvailability?.availableQuantity ??
        Math.max(0, product.quantity - productReservedQuantity));
  const isOutOfStock = productCapacity === 0;
  const remainingStock =
    productCapacity === null ? null : Math.max(0, productCapacity - selectedQuantity);
  const activeUnitCount = product.units.filter(
    (unit) => (unit.lifecycleStatus || "active") === "active",
  ).length;
  const selectableQuantity = product.trackUnits
    ? Math.max(0, activeUnitCount || product.quantity)
    : product.stockKind === "untracked"
      ? null
      : Math.max(0, product.quantity);
  const canAddLine = selectableQuantity === null || selectableQuantity - selectedQuantity > 0;
  const axes = (product.bookingAttributeAxes || [])
    .slice()
    .sort((a, b) => a.position - b.position);
  const hasBookingAttributes = product.trackUnits && axes.length > 0;

  const lineStates = productLines.map((line) => ({
    line,
    pricing: getProductPricingDetails(product, line),
    constraints: getLineQuantityConstraints(
      product,
      line,
      productLines,
      productReservedQuantity,
      periodAvailability.reservedByProductCombination,
      hasSelectedPeriod,
      periodProductAvailability,
    ),
  }));
  const productTotal = lineStates.reduce((sum, { pricing }) => sum + pricing.lineSubtotal, 0);
  const summaryPricing = lineStates[0]?.pricing ?? getProductPricingDetails(product);
  // The product's price, wherever it reads (top right), holds every saving,
  // a discount set on one line included, reckoned as the summary does.
  const productOriginalTotal = lineStates.reduce((sum, { line, pricing }) => {
    if (!pricing.hasPriceOverride) {
      return sum + Math.max(pricing.lineOriginalSubtotal, pricing.lineSubtotal);
    }
    const calculatedSubtotal = getProductPricingDetails(product, {
      ...line,
      priceOverride: undefined,
    }).lineSubtotal;
    return (
      sum + Math.max(pricing.lineOriginalSubtotal, calculatedSubtotal, pricing.lineSubtotal)
    );
  }, 0);
  const productSavings = productOriginalTotal - productTotal;
  const discountDisplay =
    productOriginalTotal > 0 ? (productSavings / productOriginalTotal) * 100 : null;
  const hasFullSelectionLine = lineStates.some(
    ({ constraints }) => constraints.selectionMode === "full",
  );

  const getPeriodLabel = (minutes: number) => {
    const period = minutesToPriceDuration(minutes);
    if (period.unit === "minute") return `${period.duration} min`;
    const label = tCommon(`${period.unit}Unit`, { count: period.duration });
    return period.duration === 1 ? label : `${period.duration} ${label}`;
  };
  const unitPriceLabel = `${formatCurrency(summaryPricing.basePrice)}/${
    product.basePeriodMinutes && product.basePeriodMinutes > 0
      ? getPeriodLabel(product.basePeriodMinutes)
      : tCommon(`${summaryPricing.productPricingMode}Unit`, { count: 1 })
  }`;

  // How the price is reached, in the storefront's words, then the billed
  // length when it is not the rental's.
  const billingParts = formatBillingNote(
    getLineBillingNote({ product, startDate, endDate, timezone }),
    durationLabel,
  );
  const ratePlanLabel =
    summaryPricing.ratePlan && summaryPricing.ratePlan.length > 0
      ? summaryPricing.ratePlan
          .slice()
          .sort((a, b) => b.rate.period - a.rate.period)
          .map(
            (entry) =>
              `${entry.quantity > 1 ? `${entry.quantity}× ` : ""}${getPeriodLabel(entry.rate.period)}`,
          )
          .join(" + ")
      : null;
  // A flat price is one price whatever the length: it reads "Forfait", as on
  // the product's page and the storefront, never a price per day.
  const pricingNote =
    product.pricingKind === "fixed"
      ? [tProductForm("fixedPriceLabel")]
      : summaryPricing.productDuration > 0 && summaryPricing.isRateBased
        ? billingParts.length > 0
          ? billingParts
          : [ratePlanLabel ?? unitPriceLabel]
        : [unitPriceLabel, ...billingParts];

  const axisLabel = axes.map((axis) => lowerFirst(axis.label)).join(" / ");
  // One line and no size to choose: its quantity and price sit on the
  // product's own row, and the price is said once.
  const isSingleLine = lineStates.length === 1 && !hasBookingAttributes;
  // The product's price at the top right, one place on every card: a lone
  // line without size says it on its own row, there; otherwise the header
  // does, and a lone size line keeps its price column empty, aligned.
  const showProductTotal = !isSingleLine && lineStates.length > 0;

  // A discount per line: a product with sizes has one per size, beside its
  // picker; a product without has one, at the foot of its card.
  const openDiscount = ({ line, pricing }: (typeof lineStates)[number]) =>
    openPriceOverrideDialog(
      [{ lineId: line.lineId, calculatedPrice: pricing.calculatedPrice }],
      pricing.productPricingMode,
      pricing.productDuration,
      line.quantity,
      pricingNote.join(" · "),
    );
  const singleLineState = isSingleLine ? lineStates[0] : undefined;
  const canDiscountProduct =
    singleLineState !== undefined && singleLineState.pricing.productDuration > 0;

  const lineRows = lineStates.map((lineState) => {
    const { line, pricing, constraints } = lineState;
    const lineMaxQuantity = constraints.lineMaxQuantity;
    const canIncrease = lineMaxQuantity === null || line.quantity < lineMaxQuantity;

    return (
      <NewReservationProductLineRow
        key={line.lineId}
        productName={product.name}
        line={line}
        axes={hasBookingAttributes ? axes : []}
        axisOptions={
          hasBookingAttributes
            ? Object.fromEntries(
                axes.map((axis) => [
                  axis.key,
                  getAxisValueOptions(
                    product,
                    axis.key,
                    line,
                    productLines,
                    productCombinations,
                  ),
                ]),
              )
            : {}
        }
        pricing={pricing}
        canIncrease={canIncrease}
        showLimitReached={limitLineId === line.lineId && !canIncrease}
        maxQuantity={lineMaxQuantity}
        onDecrease={() => {
          setLimitLineId(null);
          updateQuantity(line.lineId, -1);
        }}
        onIncrease={() => {
          if (!canIncrease) {
            setLimitLineId(line.lineId);
            return;
          }
          updateQuantity(line.lineId, 1);
        }}
        onQuantityChange={(quantity) => {
          setLimitLineId(null);
          updateQuantity(line.lineId, quantity - line.quantity);
        }}
        onQuantityOverMax={() => setLimitLineId(line.lineId)}
        onAttributeChange={(axisKey, value) => {
          setLimitLineId(null);
          updateSelectedAttributes(line.lineId, axisKey, value);
        }}
        onRemove={() => removeSelectedProductLine(line.lineId)}
        onDiscount={
          hasBookingAttributes && pricing.productDuration > 0
            ? () => openDiscount(lineState)
            : undefined
        }
        reference={
          isSingleLine ? { original: productOriginalTotal, percent: discountDisplay } : undefined
        }
        showPrice={isSingleLine || lineStates.length > 1}
      />
    );
  });

  return (
    <li
      className={cn(
        "bg-muted min-w-0 rounded-xl p-3",
        isOutOfStock && "opacity-60",
      )}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
        <ProductImage
          src={product.images?.[0]}
          alt={product.name}
          sizes="40px"
          containerClassName="aspect-square h-10 w-10 shrink-0 rounded-md"
        />
        {/* The name and its note on the left, the price beside both at the
            right: no blank under the name while the price takes two lines. */}
        <div className="flex min-w-0 flex-1 items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <p className="text-sm leading-tight font-medium sm:text-base">{product.name}</p>
              {product.tulipInsurable && (
                <Badge variant="success" className="shrink-0">
                  <ShieldSolidIcon className="mr-1 h-3 w-3" />
                  {t("tulipInsurance.insurableProduct")}
                </Badge>
              )}
            </div>
            <p className="text-muted-foreground mt-0.5 text-xs wrap-break-word">
              {[
                ...pricingNote,
                isOutOfStock
                  ? null
                  : remainingStock === null
                    ? t("available")
                    : `${remainingStock} ${t("available")}`,
                summaryPricing.hasTieredPricing && !summaryPricing.hasDiscount
                  ? t("tieredPricing")
                  : null,
              ]
                .filter(Boolean)
                .join(" · ")}
              {isOutOfStock && (
                <Badge variant="failed" className="ml-2 text-xs">
                  {t("outOfStock")}
                </Badge>
              )}
            </p>
          </div>
          {/* The product's price, the price it had and its saving above it. */}
          {showProductTotal && (
            <span className="flex shrink-0 flex-col items-end tabular-nums">
              {productSavings > 0 && (
                <span className="flex items-center gap-1.5">
                  {discountDisplay != null && discountDisplay >= 1 && (
                    <Badge variant="success" className="text-xs">
                      -{Math.floor(discountDisplay)}%
                    </Badge>
                  )}
                  <span className="text-muted-foreground text-xs line-through">
                    {formatCurrency(productOriginalTotal)}
                  </span>
                </span>
              )}
              <span className="text-base font-semibold">{formatCurrency(productTotal)}</span>
            </span>
          )}
        </div>
        {isSingleLine && <ul className="basis-full sm:basis-auto">{lineRows}</ul>}
      </div>
      {canDiscountProduct && singleLineState && (
        <div className="flex justify-end pr-11 sm:pr-8">
          <DiscountLink
            hasDiscount={singleLineState.pricing.hasPriceOverride}
            onClick={() => openDiscount(singleLineState)}
          />
        </div>
      )}

      {/* Several lines (sizes): one row each under the product, the sum above. */}
      {!isSingleLine && lineStates.length > 0 && (
        <ul className="divide-border/60 mt-3 divide-y">{lineRows}</ul>
      )}

      {hasBookingAttributes && (
        <div className="mt-1 flex flex-wrap items-center gap-x-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="-ml-2.5 max-sm:h-11"
            onClick={() => addProduct(product.id)}
            disabled={!canAddLine}
          >
            <Plus data-slot="icon" className="size-4" />
            {t("addAxisLine", { axis: axisLabel })}
          </Button>
          <Popover>
            <PopoverTrigger
              openOnHover
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="text-muted-foreground hover:text-foreground size-11 sm:size-8"
                  aria-label={t("bookingAttributes")}
                />
              }
            >
              <Info className="size-4" />
            </PopoverTrigger>
            <PopoverContent className="max-w-72 text-sm" side="top">
              {hasFullSelectionLine
                ? t("quantityPerCombinationHint")
                : t("quantityCanSplitHint")}
            </PopoverContent>
          </Popover>
        </div>
      )}
    </li>
  );
};
