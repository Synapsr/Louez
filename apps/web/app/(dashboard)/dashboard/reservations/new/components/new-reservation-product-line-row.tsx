"use client";

import type * as React from "react";

import { BadgePercent, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";

import type { BookingAttributeAxis } from "@louez/types";
import {
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@louez/ui";
import { InputQuantity } from "@louez/ui/components/input-quantity";
import { cn } from "@louez/utils";

import { useFormatMoney } from "@/hooks/use-format-money";

import type { ProductPricingDetails, SelectedProduct } from "../types";
import type { AxisValueOption } from "../utils/variant-lines";

const NO_VALUE = "__none__";

/**
 * Enter in a line's quantity settles the typed figure; inside the
 * reservation's form it must never send the whole form. Only the typed
 * figure: Enter on − or + still presses them.
 */
export const keepEnterFromSubmitting = (event: React.KeyboardEvent) => {
  if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
    event.preventDefault();
  }
};

/**
 * A line's price and discount, as a small icon beside its delete: it opens
 * the price dialog. Filled once the line's price was changed by hand.
 * Shared by every line of the basket.
 */
export const DiscountButton = ({
  hasDiscount,
  onClick,
  lineName,
}: {
  hasDiscount: boolean;
  onClick: () => void;
  lineName: string;
}) => {
  const t = useTranslations("dashboard.reservations.manualForm");
  const label = t("lineDiscountTooltip");

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            touch
            data-attr="reservation-line-discount"
            className={cn(
              "text-muted-foreground hover:text-foreground",
              hasDiscount && "text-foreground",
            )}
            aria-label={`${label} · ${lineName}`}
            onClick={onClick}
          />
        }
      >
        <BadgePercent className="size-3.5" />
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
};

/**
 * A price in the basket's one price column: the price on top, and under it,
 * muted, the saving and the price it had, struck. Two lines at most, never
 * three figures in a row; a fixed width, so every card's prices align.
 */
export const PriceStack = ({
  price,
  percent,
  original,
  strong,
  raised,
}: {
  price: React.ReactNode;
  /** The saving in percent; shown from 1 %. */
  percent?: number | null;
  /** The price before the saving, struck. */
  original?: string | null;
  /** The product's own total (header): a step larger. */
  strong?: boolean;
  /** A price set above the calculated one: said in warning ink. */
  raised?: boolean;
}) => (
  <span className="flex w-28 shrink-0 flex-col items-end pr-xs whitespace-nowrap tabular-nums">
    <span
      className={cn(
        "font-heavy",
        strong ? "text-body-l" : "text-body-m",
        raised && "text-warning-ink",
      )}
    >
      {price}
    </span>
    {original && (
      <span className="text-muted-foreground flex items-baseline gap-xs text-body-s">
        {percent != null && percent >= 1 && <span>−{Math.floor(percent)} %</span>}
        <span className="line-through">{original}</span>
      </span>
    )}
  </span>
);

interface NewReservationProductLineRowProps {
  productName: string;
  line: SelectedProduct;
  /** The product's booking axes in display order; empty for a product without any. */
  axes: BookingAttributeAxis[];
  axisOptions: Record<string, AxisValueOption[]>;
  pricing: ProductPricingDetails;
  /** Why + no longer adds a unit, said under the line; null while it still does. */
  limitHint: string | null;
  /** The most units the line can hold; null when nothing caps it. */
  maxQuantity: number | null;
  /** A quantity typed or stepped with − and +, already within 1…maxQuantity. */
  onQuantityChange: (quantity: number) => void;
  /** The typed figure went over maxQuantity: the line says it is full. */
  onQuantityOverMax: () => void;
  onAttributeChange: (axisKey: string, value: string | undefined) => void;
  onRemove: () => void;
  /** This line's own discount (one size); absent when the product has no size to choose. */
  onDiscount?: () => void;
  /**
   * The product's price said here, as the product's own: the price it had
   * and its saving, above it. Absent: the line's discount alone is struck.
   */
  reference?: { original: number; percent: number | null };
  /** False when the product's header already says this lone line's price. */
  showPrice?: boolean;
}

/**
 * One line of a product: its option(s), quantity, price and actions on a
 * single row ("Pointure [38] · − 1 + · 171,50 € 🗑"). On a phone the
 * options take the first row and the rest wraps under them.
 */
export const NewReservationProductLineRow = ({
  productName,
  line,
  axes,
  axisOptions,
  pricing,
  limitHint,
  maxQuantity,
  onQuantityChange,
  onQuantityOverMax,
  onAttributeChange,
  onRemove,
  onDiscount,
  reference,
  showPrice = true,
}: NewReservationProductLineRowProps) => {
  const t = useTranslations("dashboard.reservations.manualForm");
  const tCommon = useTranslations("common");
  const tCart = useTranslations("storefront.cart");
  const tEdit = useTranslations("dashboard.reservations.edit");
  const formatMoney = useFormatMoney();

  const lineName = [productName, ...axes.map((axis) => line.selectedAttributes?.[axis.key])]
    .filter(Boolean)
    .join(" ");

  return (
    <li className="py-l first:pt-zero last:pb-zero">
      <div className="flex flex-wrap items-center gap-x-l gap-y-m">
        {axes.length > 0 && (
          <div className="flex min-w-0 basis-full flex-wrap items-center gap-x-l gap-y-m sm:flex-1 sm:basis-auto">
            {axes.map((axis) => {
              const selectedValue = line.selectedAttributes?.[axis.key];

              return (
                <div key={axis.key} className="flex min-w-0 flex-1 items-center gap-m sm:flex-none">
                  <span className="text-muted-foreground shrink-0 text-body-m">{axis.label}</span>
                  <Select
                    value={selectedValue || NO_VALUE}
                    onValueChange={(value) =>
                      onAttributeChange(
                        axis.key,
                        value && value !== NO_VALUE ? String(value) : undefined,
                      )
                    }
                  >
                    <SelectTrigger
                      aria-label={axis.label}
                      className="min-w-0 flex-1 sm:w-36 sm:flex-none"
                    >
                      <SelectValue>
                        <span className={cn(!selectedValue && "text-muted-foreground")}>
                          {selectedValue || t("bookingAttributeNone")}
                        </span>
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NO_VALUE} label={t("bookingAttributeNone")}>
                        {t("bookingAttributeNone")}
                      </SelectItem>
                      {(axisOptions[axis.key] ?? []).map((option) => (
                        <SelectItem
                          key={option.value}
                          value={option.value}
                          label={option.value}
                          disabled={option.value !== selectedValue && option.available <= 0}
                        >
                          <span className="flex w-full items-center justify-between gap-xl">
                            <span>{option.value}</span>
                            <span className="text-muted-foreground text-body-s tabular-nums">
                              {option.reserved
                                ? tEdit("unavailableForPeriod")
                                : `${option.available} ${t("available")}`}
                            </span>
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              );
            })}
          </div>
        )}

        {/* Enter settles the typed figure; it never sends the whole form. */}
        <div
          className="flex items-center"
          data-attr="reservation-line-quantity"
          onKeyDown={keepEnterFromSubmitting}
        >
          <InputQuantity
            variant="split"
            bare
            editable
            touch
            min={1}
            // A line never caps under one unit, as typing always kept one.
            max={maxQuantity === null ? null : Math.max(1, maxQuantity)}
            value={line.quantity}
            onChange={onQuantityChange}
            onOverMax={onQuantityOverMax}
            ariaLabel={tCart("quantityOf", { name: lineName })}
          />
        </div>

        <div className="ml-auto flex shrink-0 items-center">
          {/* One price column on every line of the basket: the price, and
              under it the saving and the price it had, muted and struck. No
              colour: a saving is said, not shouted. A lone size line leaves
              it to the product's header. */}
          {showPrice && (
            <PriceStack
              price={formatMoney(pricing.lineSubtotal)}
              percent={
                reference && reference.original > pricing.lineSubtotal ? reference.percent : null
              }
              original={
                reference
                  ? reference.original > pricing.lineSubtotal
                    ? formatMoney(reference.original)
                    : null
                  : pricing.hasPriceOverride
                    ? formatMoney(pricing.calculatedPrice * line.quantity * pricing.productDuration)
                    : null
              }
              raised={pricing.hasPriceOverride && pricing.effectivePrice > pricing.calculatedPrice}
            />
          )}
          {onDiscount && (
            <DiscountButton
              hasDiscount={pricing.hasPriceOverride}
              onClick={onDiscount}
              lineName={lineName}
            />
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            touch
            className="text-muted-foreground hover:text-destructive"
            aria-label={`${tCommon("remove")} ${lineName}`}
            onClick={onRemove}
          >
            <Trash2 className="size-3.5" />
          </Button>
        </div>
      </div>
      {/* Under the price and actions, at the row's end, in the card's muted
          ink: a fact about the stock, not a warning. Zero width of its own,
          so a long hint wraps inside the row instead of widening it. */}
      {limitHint && (
        <p
          role="status"
          className="text-muted-foreground mt-m w-0 min-w-full text-right text-body-s text-pretty"
        >
          {limitHint}
        </p>
      )}
    </li>
  );
};
