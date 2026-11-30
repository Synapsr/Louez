"use client";

import { Minus, PenLine, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";

import type { BookingAttributeAxis } from "@louez/types";
import {
  Badge,
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@louez/ui";
import { cn, formatCurrency } from "@louez/utils";

import type { ProductPricingDetails, SelectedProduct } from "../types";
import type { AxisValueOption } from "../utils/variant-lines";

import { ReservationQuantityInput } from "./reservation-quantity-input";

const NO_VALUE = "__none__";

/**
 * A line's discount, as a link under its price: "Ajouter une remise", then
 * "Modifier la remise" once one is set. Shared by every line of the basket.
 */
export const DiscountLink = ({
  hasDiscount,
  onClick,
}: {
  hasDiscount: boolean;
  onClick: () => void;
}) => {
  const t = useTranslations("dashboard.reservations.manualForm");

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="text-primary hover:text-primary -mr-2.5 max-sm:h-11"
      onClick={onClick}
    >
      {hasDiscount ? (
        <PenLine data-slot="icon" className="size-4" />
      ) : (
        <Plus data-slot="icon" className="size-4" />
      )}
      {hasDiscount ? t("globalDiscount.edit") : t("globalDiscount.add")}
    </Button>
  );
};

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
  /** The most units the line can hold; null when nothing caps it. */
  maxQuantity: number | null;
  onDecrease: () => void;
  onIncrease: () => void;
  /** A quantity typed between − and +, already within 1…maxQuantity. */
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
  canIncrease,
  showLimitReached,
  maxQuantity,
  onDecrease,
  onIncrease,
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
          <ReservationQuantityInput
            value={line.quantity}
            max={maxQuantity}
            onChange={onQuantityChange}
            onOverMax={onQuantityOverMax}
            ariaLabel={tCart("quantityOf", { name: lineName })}
          />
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
          {/* One price column on every line of the basket: the price it had,
              struck, above the price it has, so nothing wraps. A lone size
              line leaves it to the product's header: no column left empty. */}
          {showPrice && (
            <span className="flex min-w-20 flex-col items-end pr-1 text-sm tabular-nums sm:w-24">
              {reference && reference.original > pricing.lineSubtotal && (
                <span className="flex items-center gap-1.5">
                  {reference.percent != null && reference.percent >= 1 && (
                    <Badge variant="success" className="text-xs">
                      -{Math.floor(reference.percent)}%
                    </Badge>
                  )}
                  <span className="text-muted-foreground text-xs line-through">
                    {formatCurrency(reference.original)}
                  </span>
                </span>
              )}
              {!reference && pricing.hasPriceOverride && (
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
                      ? "text-badge-success-foreground"
                      : "text-orange-700 dark:text-orange-400"),
                )}
              >
                {formatCurrency(pricing.lineSubtotal)}
              </span>
            </span>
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
      {/* Under the price it changes, so the size picker keeps its room. */}
      {onDiscount && (
        <div className="flex justify-end pr-11 sm:pr-8">
          <DiscountLink hasDiscount={pricing.hasPriceOverride} onClick={onDiscount} />
        </div>
      )}
      {showLimitReached && (
        <p role="status" className="mt-2 text-xs text-badge-warning-foreground">
          {t("lineMaxReached")}
        </p>
      )}
    </li>
  );
};
