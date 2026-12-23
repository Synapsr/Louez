"use client";

import Link from "next/link";
import { useState } from "react";

import { AlertTriangle, Lock, PenLine, RotateCcw, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";

import type { PricingMode } from "@louez/types";
import {
  Badge,
  Button,
  Input,
  InputPrice,
  Label,
  Popover,
  PopoverPopup,
  PopoverTitle,
  PopoverTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@louez/ui";
import { InputQuantity } from "@louez/ui/components/input-quantity";
import { SegmentedControl, SegmentedControlItem } from "@louez/ui/components/segmented-control";
import { cn, formatCurrency } from "@louez/utils";

import { ProductImage } from "@/components/product/product-image";
import { useFormatLocale } from "@/hooks/use-format-locale";

import {
  ReservationCustomItemTile,
  ReservationLineCard,
} from "../../../new/components/new-reservation-line-card";
import { PriceStack } from "../../../new/components/new-reservation-product-line-row";
import { TulipInsuranceChip } from "../../../new/components/new-reservation-tulip-insurance";
import { usePricingModeLabels } from "../../../new/hooks/use-pricing-mode-labels";
import type { AvailabilityWarning, CalculatedEditableItem } from "../types";

interface EditReservationItemCardProps {
  item: CalculatedEditableItem;
  warning: AvailabilityWarning | undefined;
  /**
   * The price the line had before its savings (a rate's, a discount set on
   * the line), or null when nothing was saved: struck above its price.
   */
  originalTotal: number | null;
  itemsCount: number;
  currencySymbol: string;
  /** The reservation's currency, the amounts shown in it. */
  currency: string;
  onQuantityChange: (itemId: string, quantity: number) => void;
  /** A price the field committed, with the one it showed: an unchanged one types nothing. */
  onPriceChange: (
    itemId: string,
    price: number,
    shownUnitPrice: number,
    pricingMode: PricingMode,
  ) => void;
  onTotalPriceChange: (
    itemId: string,
    totalPrice: number,
    shownTotalPrice: number,
    pricingMode: PricingMode,
  ) => void;
  onDepositChange: (itemId: string, depositPerUnit: number) => void;
  onToggleManualPrice: (
    itemId: string,
    effectiveUnitPrice?: number,
    pricingMode?: PricingMode,
  ) => void;
  onRemoveItem: (itemId: string) => void;
  /** Tulip insurance of the line's product (all its lines), when it is insurable. */
  insurance?: { insured: boolean; locked: boolean; lockedHint?: string; onToggle: () => void };
}

/**
 * One line of the reservation on a single row: its picture, its name and what
 * it is (options, length, rate) on the left; its quantity, its price (a click
 * opens the price's popover: unit price, total, deposit) and the bin on the right.
 */
export function EditReservationItemCard({
  item,
  warning,
  originalTotal,
  itemsCount,
  currencySymbol,
  currency,
  onQuantityChange,
  onPriceChange,
  onTotalPriceChange,
  onDepositChange,
  onToggleManualPrice,
  onRemoveItem,
  insurance,
}: EditReservationItemCardProps) {
  const t = useTranslations("dashboard.reservations");
  const tForm = useTranslations("dashboard.reservations.manualForm");
  const tCart = useTranslations("storefront.cart");
  const tCommon = useTranslations("common");
  const tProductForm = useTranslations("dashboard.products.form");
  const { intl: formatLocale } = useFormatLocale();
  // The period as creation says it: "3 days", "€50.00/day", and "€/day" in the price field.
  const { perUnit, units } = usePricingModeLabels();

  const unitLabel = units(item.displayPricingMode, 1);
  const isFixedPrice = item.pricingKind === "fixed";
  const isCustomItem = !item.product && !item.productId;
  const displayedUnitPrice = item.isManualPrice ? item.unitPrice : item.effectiveUnitPrice;
  // A reservation keeps at least one item. The button stays focusable so the
  // tooltip and the click toast can explain why it does nothing.
  const isLastItem = itemsCount <= 1;

  // The options the line was booked with, named by the product's axes.
  const axisLabels = new Map(
    (item.product?.bookingAttributeAxes ?? []).map((axis) => [axis.key, axis.label]),
  );
  // Read-only here: shown where the creation puts its picker, at the row's start.
  const options = Object.entries(item.productSnapshot.selectedAttributes ?? {})
    .filter(([, value]) => Boolean(value && String(value).trim()))
    .sort(([a], [b]) => a.localeCompare(b, "en"))
    .map(([key, value]) => ({
      key,
      label: axisLabels.get(key) ?? key,
      value: String(value).trim(),
    }));
  const rateLabel = isFixedPrice
    ? `${item.quantity} × ${formatCurrency(displayedUnitPrice, currency, formatLocale)} · ${tProductForm("fixedPriceLabel")}`
    : `${item.quantity} × ${item.displayDuration} ${units(
        item.displayPricingMode,
        item.displayDuration,
      )} · ${formatCurrency(displayedUnitPrice, currency, formatLocale)}/${unitLabel}`;
  const tierDiscount = item.tierDiscount;
  const tierLabel = !tierDiscount
    ? null
    : tierDiscount.threshold
      ? t("edit.tierDiscountFrom", {
          percent: tierDiscount.percent,
          count: tierDiscount.threshold.minDuration,
          unit: units(tierDiscount.threshold.pricingMode, tierDiscount.threshold.minDuration),
        })
      : t("edit.tierDiscount", { percent: tierDiscount.percent });
  const note = [rateLabel, !item.isManualPrice && tierLabel].filter(Boolean).join(" · ");
  // A price set by hand stays per unit (or flat): the line total still follows
  // the quantity, and the rental's length unless the price is flat.
  const manualPriceHint = isFixedPrice ? t("edit.manualPriceHintFixed") : t("edit.manualPriceHint");

  const savedPercent =
    originalTotal !== null && originalTotal > 0
      ? // Rounded to the cent first: 10 % off 1008 is 9.999… % in floating point.
        Math.floor(Math.round(((originalTotal - item.totalPrice) / originalTotal) * 10000) / 100)
      : null;

  const canLock = Boolean(item.product || (item.productId && !item.isManualPrice));

  // The discount starts from the line's full price (before its savings).
  const [discountKind, setDiscountKind] = useState<"percent" | "amount">("percent");
  const [discountValue, setDiscountValue] = useState("");
  const fullPrice = originalTotal ?? item.totalPrice;
  const discountNumber = Number.parseFloat(discountValue);
  const discountTotal =
    Number.isFinite(discountNumber) && discountNumber > 0
      ? Math.max(
          0,
          Math.round(
            (discountKind === "percent"
              ? fullPrice * (1 - Math.min(discountNumber, 100) / 100)
              : fullPrice - discountNumber) * 100,
          ) / 100,
        )
      : null;
  const applyDiscount = () => {
    if (discountTotal === null) return;
    onTotalPriceChange(item.id, discountTotal, item.totalPrice, item.displayPricingMode);
    setDiscountValue("");
  };
  const priceFieldLabel = (label: string) => `${label}, ${item.productSnapshot.name}`;
  // The unit price's label says its period, for a screen reader too.
  const unitPriceLabel = isFixedPrice
    ? t("edit.unitPrice")
    : `${t("edit.unitPrice")} / ${unitLabel}`;

  return (
    <ReservationLineCard
      id={item.productId ? `edit-item-product-${item.productId}` : undefined}
      className={cn(
        // The same muted card as a line at creation.
        "flex flex-wrap items-center gap-x-l gap-y-m",
        // Lit for a moment when the summary's "View" brings you here.
        "relative before:pointer-events-none before:absolute before:inset-0 before:corner-l before:bg-warning/12 before:opacity-0 before:transition-opacity before:duration-500 data-flash:before:opacity-100",
      )}
    >
      {/* What it is: picture, name, rate and options. */}
      <div className="flex min-w-[min(100%,14rem)] flex-1 items-center gap-l">
        {isCustomItem ? (
          <ReservationCustomItemTile />
        ) : (
          <ProductImage
            src={item.product?.images?.[0] ?? item.productSnapshot.images?.[0]}
            alt=""
            sizes="54px"
            containerClassName="h-10 shrink-0 rounded-md"
          />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-center gap-x-m gap-y-xs">
            {item.product && item.productId ? (
              <Link
                href={`/dashboard/products/${item.productId}`}
                // A new tab: the edit in progress stays where it was.
                target="_blank"
                rel="noopener noreferrer"
                className="min-w-0 text-body-m font-medium wrap-break-word hover:underline"
              >
                {item.productSnapshot.name}
              </Link>
            ) : (
              <p className="text-body-m font-medium wrap-break-word">{item.productSnapshot.name}</p>
            )}
            {!item.product && (
              <Badge variant="secondary" className="shrink-0">
                {tForm("customItem.badge")}
              </Badge>
            )}
          </div>
          {/* The insurance chip opens the note under the name, as at creation:
              the same place on every line, whatever the name's length. */}
          <div className="mt-xs flex min-w-0 flex-wrap items-center gap-x-m gap-y-xs text-body-s text-muted-foreground tabular-nums">
            {insurance && (
              <TulipInsuranceChip
                insured={insurance.insured}
                locked={insurance.locked}
                lockedHint={insurance.lockedHint}
                onToggle={insurance.onToggle}
              />
            )}
            {/* A price set by hand is said on the line, as in production: no
                need to open each price to find them. Its tooltip says what it
                locks; the price's popover says it too, for a touch screen. */}
            {item.isManualPrice && item.product && (
              <Tooltip>
                <TooltipTrigger
                  tabIndex={0}
                  render={
                    <Badge
                      variant="tertiary"
                      size="xs"
                      className="shrink-0 cursor-help font-body outline-none focus-visible:ring-1 focus-visible:ring-ring/50"
                    />
                  }
                >
                  {tForm("priceOverride.modified")}
                </TooltipTrigger>
                <TooltipContent>{manualPriceHint}</TooltipContent>
              </Tooltip>
            )}
            {/* A conflict is a "to do" badge on the line it already has, centred on its text. */}
            {warning && (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Badge
                      variant="warning"
                      className="-my-xxs shrink-0 cursor-help tabular-nums"
                    />
                  }
                >
                  <AlertTriangle aria-hidden />
                  {t("edit.stockConflictInline", {
                    requested: warning.requestedQuantity,
                    available: warning.availableQuantity,
                  })}
                </TooltipTrigger>
                <TooltipContent>
                  {(warning.turnoverBufferMinutes ?? 0) > 0
                    ? tForm("warnings.turnoverBufferConflictDetails", {
                        duration: warning.turnoverBufferMinutes ?? 0,
                      })
                    : t("edit.availabilityConflicts", { count: 1 })}
                </TooltipContent>
              </Tooltip>
            )}
            <span className="min-w-0 wrap-break-word">
              {[note, ...options.map((option) => `${option.label} ${option.value}`)].join(" · ")}
            </span>
          </div>
        </div>
      </div>

      {/* What it costs: quantity, price (opens its popover), bin. */}
      <div className="ml-auto flex shrink-0 items-center gap-l">
        <InputQuantity
          variant="split"
          bare
          editable
          touch
          min={1}
          max={null}
          value={item.quantity}
          onChange={(quantity) => onQuantityChange(item.id, quantity)}
          ariaLabel={tCart("quantityOf", { name: item.productSnapshot.name })}
        />

        <Popover>
          <PopoverTrigger
            render={
              <button
                type="button"
                aria-label={priceFieldLabel(tForm("priceOverride.dialogTitle"))}
                className="group/price -my-xs flex flex-col items-end corner-m py-xs ps-s text-end outline-none transition-colors hover:bg-accent focus-visible:ring-1 focus-visible:ring-ring/50 data-popup-open:bg-accent"
              />
            }
          >
            {/* As at creation: the price on top, its saving and the price it
                had under it, one column wide on every line. */}
            <PriceStack
              price={
                <span className="flex items-center gap-s">
                  <PenLine
                    aria-hidden
                    className="size-3.5 text-muted-foreground opacity-60 transition-opacity group-hover/price:opacity-100"
                  />
                  {formatCurrency(item.totalPrice, currency, formatLocale)}
                </span>
              }
              percent={savedPercent}
              original={
                originalTotal !== null
                  ? formatCurrency(originalTotal, currency, formatLocale)
                  : null
              }
            />
          </PopoverTrigger>
          <PopoverPopup align="end" className="w-[22rem]">
            <div className="flex flex-col gap-l p-s">
              <div className="flex items-center justify-between gap-m">
                <PopoverTitle className="text-body-m font-medium">
                  {tForm("priceOverride.dialogTitle")}
                </PopoverTitle>
                {item.isManualPrice ? (
                  <Badge variant="warning">{tForm("priceOverride.modified")}</Badge>
                ) : tierLabel ? (
                  <Badge variant="success" className="tabular-nums">
                    {tierLabel}
                  </Badge>
                ) : null}
              </div>
              {item.isManualPrice && (
                <p className="text-body-s text-muted-foreground">{manualPriceHint}</p>
              )}

              <div className="grid grid-cols-2 gap-m">
                <div className="space-y-xs">
                  <Label className="text-body-s text-muted-foreground">{unitPriceLabel}</Label>
                  <InputPrice
                    value={displayedUnitPrice}
                    onValueCommitted={(price) =>
                      onPriceChange(item.id, price, displayedUnitPrice, item.displayPricingMode)
                    }
                    suffix={
                      isFixedPrice
                        ? currencySymbol
                        : `${currencySymbol}/${perUnit(item.displayPricingMode)}`
                    }
                    ariaLabel={priceFieldLabel(unitPriceLabel)}
                    className="w-full"
                    wrapperClassName="w-full"
                  />
                </div>
                <div className="space-y-xs">
                  <Label className="text-body-s text-muted-foreground">{t("edit.total")}</Label>
                  <InputPrice
                    value={item.totalPrice}
                    onValueCommitted={(totalPrice) =>
                      onTotalPriceChange(
                        item.id,
                        totalPrice,
                        item.totalPrice,
                        item.displayPricingMode,
                      )
                    }
                    suffix={currencySymbol}
                    ariaLabel={priceFieldLabel(tForm("customItem.totalPrice"))}
                    className="w-full"
                    wrapperClassName="w-full"
                  />
                </div>
              </div>

              {/* A quick discount off the line's full price, in % or in money. */}
              <div className="space-y-xs">
                <Label className="text-body-s text-muted-foreground">
                  {tForm("priceOverride.discount")}
                </Label>
                <div className="flex items-center gap-s">
                  <SegmentedControl
                    aria-label={tForm("priceOverride.discount")}
                    value={discountKind}
                    onValueChange={(value) => setDiscountKind(value as "percent" | "amount")}
                  >
                    <SegmentedControlItem value="percent">%</SegmentedControlItem>
                    <SegmentedControlItem value="amount">{currencySymbol}</SegmentedControlItem>
                  </SegmentedControl>
                  <Input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step={discountKind === "percent" ? "1" : "0.01"}
                    placeholder={discountKind === "percent" ? "10" : "0.00"}
                    value={discountValue}
                    onChange={(event) => setDiscountValue(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        applyDiscount();
                      }
                    }}
                    aria-label={priceFieldLabel(tForm("priceOverride.discount"))}
                    className="min-w-0 flex-1 tabular-nums"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!discountTotal}
                    onClick={applyDiscount}
                  >
                    {tForm("priceOverride.apply")}
                  </Button>
                </div>
                {discountTotal !== null && (
                  <p className="text-body-s text-muted-foreground tabular-nums">
                    {formatCurrency(fullPrice, currency, formatLocale)} →{" "}
                    <span className="font-medium text-foreground">
                      {formatCurrency(discountTotal, currency, formatLocale)}
                    </span>
                  </p>
                )}
              </div>

              {/* The deposit per unit, as it is stored and as production typed
                  it: what the line holds in all is said beside it. */}
              <div className="space-y-xs">
                <Label className="flex items-baseline justify-between gap-m text-body-s text-muted-foreground">
                  {t("edit.deposit")}
                  {item.quantity > 1 && (
                    <span className="tabular-nums">
                      × {item.quantity} ={" "}
                      {formatCurrency(item.depositPerUnit * item.quantity, currency, formatLocale)}
                    </span>
                  )}
                </Label>
                <InputPrice
                  value={item.depositPerUnit}
                  onValueCommitted={(depositPerUnit) => onDepositChange(item.id, depositPerUnit)}
                  suffix={currencySymbol}
                  ariaLabel={priceFieldLabel(t("edit.deposit"))}
                  className="w-full"
                  wrapperClassName="w-full"
                />
              </div>

              {/* The automatic price: back to it, or keep today's one whatever the dates do.
                  A line whose product was deleted can be locked, never unlocked. */}
              {canLock && (
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  onClick={() =>
                    onToggleManualPrice(item.id, item.effectiveUnitPrice, item.displayPricingMode)
                  }
                >
                  {item.isManualPrice ? (
                    <>
                      <RotateCcw data-slot="icon" />
                      {tForm("priceOverride.resetAuto")}
                    </>
                  ) : (
                    <>
                      <Lock data-slot="icon" />
                      {t("edit.lockPrice")}
                    </>
                  )}
                </Button>
              )}
            </div>
          </PopoverPopup>
        </Popover>

        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                touch
                onClick={() => onRemoveItem(item.id)}
                aria-disabled={isLastItem}
                aria-label={`${tCommon("delete")} ${item.productSnapshot.name}`}
                className={cn(
                  "-me-s shrink-0 text-muted-foreground",
                  isLastItem ? "cursor-not-allowed opacity-50" : "hover:text-destructive",
                )}
              />
            }
          >
            <Trash2 className="size-3.5" />
          </TooltipTrigger>
          <TooltipContent>
            {isLastItem ? t("edit.cannotRemoveLastItem") : tCommon("delete")}
          </TooltipContent>
        </Tooltip>
      </div>
    </ReservationLineCard>
  );
}
