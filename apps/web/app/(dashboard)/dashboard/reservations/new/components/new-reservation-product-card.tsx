"use client";

import { useState } from "react";

import { Info, Plus } from "lucide-react";
import { useTranslations } from "next-intl";

import type { PricingMode } from "@louez/types";
import { Badge, Button, Popover, PopoverContent, PopoverTrigger } from "@louez/ui";
import type { StockQuantityLimit } from "@louez/utils";
import { cn, minutesToPriceDuration } from "@louez/utils";

import { ProductImage } from "@/components/product/product-image";
import { useStoreTimezone } from "@/contexts/store-context";
import { useBillingNoteLabel } from "@/hooks/use-billing-note-label";
import { getLineBillingNote } from "@/lib/reservations/util.billed-duration";
import { useFormatMoney } from "@/hooks/use-format-money";

import type { PeriodAvailability } from "../hooks/use-new-reservation-warnings";
import type { Product, ProductPricingDetails, SelectedProduct } from "../types";
import {
  buildProductCombinations,
  getAxisValueOptions,
  getLineQuantityConstraints,
} from "../utils/variant-lines";
import { ReservationLineCard } from "./new-reservation-line-card";
import { NewReservationProductLineRow, PriceStack } from "./new-reservation-product-line-row";
import { TulipInsuranceChip } from "./new-reservation-tulip-insurance";

interface NewReservationProductCardProps {
  product: Product;
  productLines: SelectedProduct[];
  periodAvailability: PeriodAvailability;
  hasSelectedPeriod: boolean;
  startDate: Date | undefined;
  endDate: Date | undefined;
  /** The rental's own length in words, for "2 jours, 20 heures facturés 1 semaine". */
  durationLabel: string;
  /** The reservation does not bill its pickup day. */
  pickupDayUnbilled?: boolean;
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
  /** Tulip insurance of this product (all its lines), when it is insurable. */
  insurance?: { insured: boolean; locked: boolean; onToggle: () => void };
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
  pickupDayUnbilled = false,
  addProduct,
  updateQuantity,
  updateSelectedAttributes,
  removeSelectedProductLine,
  openPriceOverrideDialog,
  getProductPricingDetails,
  insurance,
}: NewReservationProductCardProps) => {
  const t = useTranslations("dashboard.reservations.manualForm");
  const tCommon = useTranslations("common");
  const tProductForm = useTranslations("dashboard.products.form");
  const formatMoney = useFormatMoney();
  const timezone = useStoreTimezone();
  const formatBillingNote = useBillingNoteLabel();
  // The line whose quantity was typed past its stock: the limit is said there.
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
  const axes = (product.bookingAttributeAxes || []).slice().sort((a, b) => a.position - b.position);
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
    return sum + Math.max(pricing.lineOriginalSubtotal, calculatedSubtotal, pricing.lineSubtotal);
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
  const unitPriceLabel = `${formatMoney(summaryPricing.basePrice)}/${
    product.basePeriodMinutes && product.basePeriodMinutes > 0
      ? getPeriodLabel(product.basePeriodMinutes)
      : tCommon(`${summaryPricing.productPricingMode}Unit`, { count: 1 })
  }`;

  // How the price is reached, in the storefront's words, then the billed
  // length when it is not the rental's.
  const billingParts = formatBillingNote(
    getLineBillingNote({ product, startDate, endDate, timezone, pickupDayUnbilled }),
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

  // Every unit in the reservation is a fact about the product: said once, in
  // its note under the name, where the count of units left would stand.
  const allUnitsAdded = !canAddLine && selectableQuantity !== null;
  const productLimitHint = allUnitsAdded
    ? t("lineMaxReachedAllUnits", { count: selectableQuantity ?? 0 })
    : null;

  // Why + stops on a line, in the renter's words, when it is the line's own
  // limit: its variant, or every unit free on these dates, ran out.
  const getLimitHint = (line: SelectedProduct) => {
    const selection = hasBookingAttributes
      ? axes
          .filter((axis) => line.selectedAttributes?.[axis.key])
          .map((axis) => `${axis.label} ${line.selectedAttributes?.[axis.key]}`)
          .join(" · ")
      : "";
    return selection && remainingStock !== 0
      ? t("lineMaxReachedVariant", { selection })
      : t("lineMaxReachedPeriod");
  };

  const cappedLineIds = lineStates
    .filter(({ line, constraints }) => {
      const lineMaxQuantity = constraints.lineMaxQuantity;
      const canIncrease = lineMaxQuantity === null || line.quantity < lineMaxQuantity;
      // A line at its stock says so as soon as it gets there (with + or typed).
      const reachedMax =
        lineMaxQuantity !== null && lineMaxQuantity > 0 && line.quantity >= lineMaxQuantity;
      return reachedMax || (limitLineId === line.lineId && !canIncrease);
    })
    .map(({ line }) => line.lineId);
  const lineRowStates = lineStates.map((lineState) => {
    const { lineId } = lineState.line;
    // Every unit added is said once, in the product's note, not under a line.
    const showLimit = !allUnitsAdded && cappedLineIds.includes(lineId);

    return { ...lineState, limitHint: showLimit ? getLimitHint(lineState.line) : null };
  });
  // More asked than is free on these dates: the one conflict the stock says
  // in the warning tone, as the confirmation's availability warning does.
  const isOverbooked = productCapacity !== null && selectedQuantity > productCapacity;
  // Nothing left, and the note or a line already says why: the count would
  // say it twice.
  const showRemainingStock =
    !isOutOfStock &&
    !productLimitHint &&
    !(
      remainingStock === 0 &&
      !isOverbooked &&
      lineRowStates.some(({ limitHint }) => limitHint !== null)
    );

  const lineRows = lineRowStates.map((lineState) => {
    const { line, pricing, constraints, limitHint } = lineState;
    const lineMaxQuantity = constraints.lineMaxQuantity;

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
                  getAxisValueOptions(product, axis.key, line, productLines, productCombinations),
                ]),
              )
            : {}
        }
        pricing={pricing}
        limitHint={limitHint}
        maxQuantity={lineMaxQuantity}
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
        onDiscount={pricing.productDuration > 0 ? () => openDiscount(lineState) : undefined}
        reference={
          isSingleLine ? { original: productOriginalTotal, percent: discountDisplay } : undefined
        }
        showPrice={isSingleLine || lineStates.length > 1}
      />
    );
  });

  return (
    <ReservationLineCard className={cn(isOutOfStock && "opacity-60")}>
      <div className="flex min-w-0 flex-wrap items-center gap-x-l gap-y-m">
        <ProductImage
          src={product.images?.[0]}
          alt={product.name}
          sizes="40px"
          containerClassName="h-10 shrink-0 rounded-md"
        />
        {/* The name and its note on the left, the price beside both at the
            right: no blank under the name while the price takes two lines. */}
        <div className="flex min-w-0 flex-1 items-start justify-between gap-l">
          <div className="min-w-0 flex-1">
            <p className="text-body-m font-medium wrap-break-word sm:text-body-l">{product.name}</p>
            {/* The insurance chip opens the note under the name: the same
                place on every card, whatever the name's length. */}
            <div className="mt-xs flex min-w-0 flex-wrap items-center gap-x-m gap-y-xs">
              {insurance && (
                <TulipInsuranceChip
                  insured={insurance.insured}
                  locked={insurance.locked}
                  onToggle={insurance.onToggle}
                />
              )}
              <p className="text-muted-foreground min-w-0 text-body-s wrap-break-word">
                {[
                  ...pricingNote,
                  showRemainingStock ? (
                    <span key="stock" className={cn(isOverbooked && "text-warning-ink")}>
                      {remainingStock === null
                        ? t("available")
                        : `${remainingStock} ${t("available")}`}
                    </span>
                  ) : null,
                  productLimitHint ? (
                    <span key="limit" role="status">
                      {productLimitHint}
                    </span>
                  ) : null,
                  summaryPricing.hasTieredPricing && !summaryPricing.hasDiscount
                    ? t("tieredPricing")
                    : null,
                ]
                  .filter(Boolean)
                  .flatMap((part, index) => (index === 0 ? [part] : [" · ", part]))}
                {isOutOfStock && (
                  <Badge variant="failed" className="ml-m text-body-s">
                    {t("outOfStock")}
                  </Badge>
                )}
              </p>
            </div>
          </div>
          {/* The product's price, and under it its saving and the price it had. */}
          {showProductTotal && (
            <PriceStack
              price={formatMoney(productTotal)}
              percent={productSavings > 0 ? discountDisplay : null}
              original={productSavings > 0 ? formatMoney(productOriginalTotal) : null}
              strong
            />
          )}
        </div>
        {isSingleLine && <ul className="basis-full sm:basis-auto">{lineRows}</ul>}
      </div>

      {/* Several lines (sizes): one row each under the product, the sum above. */}
      {!isSingleLine && lineStates.length > 0 && (
        <ul className="divide-border/60 mt-l divide-y">{lineRows}</ul>
      )}

      {hasBookingAttributes && (
        <div className="mt-xs flex flex-wrap items-center gap-x-xs">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            touch
            className="-ml-l"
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
                  touch
                  className="text-muted-foreground hover:text-foreground"
                  aria-label={t("bookingAttributes")}
                />
              }
            >
              <Info className="size-4" />
            </PopoverTrigger>
            <PopoverContent className="max-w-72 text-body-m" side="top">
              {hasFullSelectionLine ? t("quantityPerCombinationHint") : t("quantityCanSplitHint")}
            </PopoverContent>
          </Popover>
        </div>
      )}
    </ReservationLineCard>
  );
};
