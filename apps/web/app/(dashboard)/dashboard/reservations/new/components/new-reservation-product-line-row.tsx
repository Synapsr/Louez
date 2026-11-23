"use client";

import { Minus, PenLine, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";

import type { BookingAttributeAxis } from "@louez/types";
import { Button, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@louez/ui";
import { cn, formatCurrency } from "@louez/utils";

import type { ProductPricingDetails, SelectedProduct } from "../types";
import type { AxisValueOption } from "../utils/variant-lines";

const NO_VALUE = "__none__";

interface NewReservationProductLineRowProps {
  productName: string;
  line: SelectedProduct;
  /** The product's booking axes in display order; empty for a product without any. */
  axes: BookingAttributeAxis[];
  axisOptions: Record<string, AxisValueOption[]>;
  pricing: ProductPricingDetails;
  /** False once the line holds every unit it can: + then explains instead of adding. */
  canIncrease: boolean;
  showLimitReached: boolean;
  onDecrease: () => void;
  onIncrease: () => void;
  onAttributeChange: (axisKey: string, value: string | undefined) => void;
  onEditPrice: () => void;
  onRemove: () => void;
}

/**
 * One line of a product: its option(s), quantity, price and actions on a
 * single row ("Pointure [38] · − 1 + · 171,50 € ✎ 🗑"). On a phone the
 * options take the first row and the rest wraps under them.
 */
export const NewReservationProductLineRow = ({
  productName,
  line,
  axes,
  axisOptions,
  pricing,
  canIncrease,
  showLimitReached,
  onDecrease,
  onIncrease,
  onAttributeChange,
  onEditPrice,
  onRemove,
}: NewReservationProductLineRowProps) => {
  const t = useTranslations("dashboard.reservations.manualForm");
  const tCommon = useTranslations("common");
  const tCart = useTranslations("storefront.cart");
  const tEdit = useTranslations("dashboard.reservations.edit");

  const lineName = [productName, ...axes.map((axis) => line.selectedAttributes?.[axis.key])]
    .filter(Boolean)
    .join(" ");
  const iconButtonClass = "size-11 sm:size-8";

  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {axes.length > 0 && (
          <div className="flex min-w-0 basis-full flex-wrap items-center gap-x-3 gap-y-2 sm:flex-1 sm:basis-auto">
            {axes.map((axis) => {
              const selectedValue = line.selectedAttributes?.[axis.key];

              return (
                <div key={axis.key} className="flex min-w-0 flex-1 items-center gap-2 sm:flex-none">
                  <span className="text-muted-foreground shrink-0 text-sm">{axis.label}</span>
                  <Select
                    value={selectedValue || NO_VALUE}
                    onValueChange={(value) =>
                      onAttributeChange(
                        axis.key,
                        value && value !== NO_VALUE ? String(value) : undefined,
                      )
                    }
                  >
                    <SelectTrigger aria-label={axis.label} className="min-w-0 flex-1 sm:w-36 sm:flex-none">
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
                          <span className="flex w-full items-center justify-between gap-4">
                            <span>{option.value}</span>
                            <span className="text-muted-foreground text-xs tabular-nums">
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

        <div className="flex items-center">
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            className={iconButtonClass}
            aria-label={tCart("decreaseQuantity", { name: lineName })}
            onClick={onDecrease}
          >
            <Minus className="size-3.5" />
          </Button>
          <span className="w-8 text-center text-sm font-medium tabular-nums">{line.quantity}</span>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            className={cn(iconButtonClass, !canIncrease && "text-muted-foreground opacity-50")}
            aria-label={tCart("increaseQuantity", { name: lineName })}
            aria-disabled={!canIncrease}
            onClick={onIncrease}
          >
            <Plus className="size-3.5" />
          </Button>
        </div>

        <div className="ml-auto flex items-center">
          <span className="flex flex-col items-end pr-1 text-sm tabular-nums sm:flex-row sm:items-baseline sm:gap-2">
            {pricing.hasPriceOverride && (
              <span className="text-muted-foreground text-xs line-through">
                {formatCurrency(
                  pricing.calculatedPrice * line.quantity * pricing.productDuration,
                )}
              </span>
            )}
            <span
              className={cn(
                "font-semibold",
                pricing.hasPriceOverride &&
                  (pricing.effectivePrice < pricing.calculatedPrice
                    ? "text-green-600 dark:text-green-500"
                    : "text-orange-600 dark:text-orange-500"),
              )}
            >
              {formatCurrency(pricing.lineSubtotal)}
            </span>
          </span>
          {pricing.productDuration > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className={cn(iconButtonClass, "text-muted-foreground hover:text-foreground")}
              aria-label={t("priceOverride.dialogTitle")}
              onClick={onEditPrice}
            >
              <PenLine className="size-3.5" />
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className={cn(iconButtonClass, "text-muted-foreground hover:text-destructive")}
            aria-label={`${tCommon("remove")} ${lineName}`}
            onClick={onRemove}
          >
            <Trash2 className="size-3.5" />
          </Button>
        </div>
      </div>
      {showLimitReached && (
        <p role="status" className="mt-2 text-xs text-amber-600 dark:text-amber-500">
          {t("lineMaxReached")}
        </p>
      )}
    </li>
  );
};
