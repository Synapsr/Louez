"use client";

import { useState } from "react";

import { AlertTriangle, Lock, PenLine, Trash2, Unlock } from "lucide-react";
import { useTranslations } from "next-intl";

import type { PricingMode } from "@louez/types";
import {
  Badge,
  Button,
  InputPrice,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@louez/ui";
import { InputQuantity } from "@louez/ui/components/input-quantity";
import { cn, formatCurrency } from "@louez/utils";

import { ProductImage } from "@/components/product/product-image";
import { useFormatLocale } from "@/hooks/use-format-locale";

import type { AvailabilityWarning, CalculatedEditableItem } from "../types";

import { TotalPriceEditor } from "./total-price-editor";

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
  getDurationUnit: (mode: PricingMode) => string;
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
}

/**
 * One line of the reservation, read as the basket of a new reservation reads
 * it: its picture, its name and what it is (options, length, rate) on the
 * left, its price at the top right with what it had before, then its
 * quantity, the link that opens its price and the bin.
 */
export function EditReservationItemCard({
  item,
  warning,
  originalTotal,
  itemsCount,
  currencySymbol,
  currency,
  getDurationUnit,
  onQuantityChange,
  onPriceChange,
  onTotalPriceChange,
  onDepositChange,
  onToggleManualPrice,
  onRemoveItem,
}: EditReservationItemCardProps) {
  const t = useTranslations("dashboard.reservations");
  const tForm = useTranslations("dashboard.reservations.manualForm");
  const tCart = useTranslations("storefront.cart");
  const tCommon = useTranslations("common");
  const tProductForm = useTranslations("dashboard.products.form");
  const { intl: formatLocale } = useFormatLocale();

  // Conflicted items start open so their controls are immediately at hand.
  const [open, setOpen] = useState(() => Boolean(warning));

  const unitLabel = getDurationUnit(item.displayPricingMode);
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
    .map(([key, value]) => ({ key, label: axisLabels.get(key) ?? key, value: String(value).trim() }));
  const rateLabel = isFixedPrice
    ? `${item.quantity} × ${formatCurrency(displayedUnitPrice, currency, formatLocale)} · ${tProductForm("fixedPriceLabel")}`
    : `${item.quantity} × ${item.displayDuration} ${unitLabel} · ${formatCurrency(
        displayedUnitPrice,
        currency,
        formatLocale,
      )}/${unitLabel}`;
  const note = [rateLabel, !item.isManualPrice && item.tierLabel]
    .filter(Boolean)
    .join(" · ");

  const savedPercent =
    originalTotal !== null && originalTotal > 0
      ? Math.floor(((originalTotal - item.totalPrice) / originalTotal) * 100)
      : null;

  return (
    <li
      id={item.productId ? `edit-item-product-${item.productId}` : undefined}
      className={cn(
        "bg-muted min-w-0 corner-l p-l transition-shadow duration-300",
        warning && "ring-warning ring-1",
      )}
    >
      <div className="flex min-w-0 items-start gap-l">
        {isCustomItem ? (
          <span className={cn(
            "flex size-10 shrink-0 items-center justify-center",
            "corner-s",
            "bg-background text-muted-foreground",
          )}>
            <PenLine className="size-4" />
          </span>
        ) : (
          <ProductImage
            src={item.product?.images?.[0] ?? item.productSnapshot.images?.[0]}
            alt=""
            sizes="40px"
            containerClassName="aspect-square size-10 shrink-0 rounded-md"
          />
        )}
        {/* The name and its note on the left, the price beside both at the
            right: no blank under the name. */}
        <div className="flex min-w-0 flex-1 items-start justify-between gap-l">
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-wrap items-center gap-x-m gap-y-xs">
              <p className="text-body-m font-medium wrap-break-word sm:text-body-l">
                {item.productSnapshot.name}
              </p>
              {!item.product && (
                <Badge variant="secondary" className="shrink-0 text-body-s">
                  {tForm("customItem.badge")}
                </Badge>
              )}
            </div>
            <p className="text-muted-foreground mt-xxs text-body-s tabular-nums wrap-break-word">
              {note}
            </p>
            {warning &&
              ((warning.turnoverBufferMinutes ?? 0) > 0 ? (
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <span className={cn(
                        "flex w-fit items-center gap-xs",
                        "mt-xs",
                        "text-body-s",
                        "cursor-help text-warning-ink",
                      )} />
                    }
                  >
                    <AlertTriangle className="h-3 w-3" />
                    {t("edit.stockConflictInline", {
                      requested: warning.requestedQuantity,
                      available: warning.availableQuantity,
                    })}
                  </TooltipTrigger>
                  <TooltipContent>
                    {tForm("warnings.turnoverBufferConflictDetails", {
                      duration: warning.turnoverBufferMinutes ?? 0,
                    })}
                  </TooltipContent>
                </Tooltip>
              ) : (
                <span className="mt-xs flex items-center gap-xs text-body-s text-warning-ink">
                  <AlertTriangle className="h-3 w-3" />
                  {t("edit.stockConflictInline", {
                    requested: warning.requestedQuantity,
                    available: warning.availableQuantity,
                  })}
                </span>
              ))}
          </div>
          {/* Its price, and above it the price it had and its saving. */}
          <span className="flex shrink-0 flex-col items-end tabular-nums">
            {originalTotal !== null && (
              <span className="flex items-center gap-s">
                {savedPercent !== null && savedPercent >= 1 && (
                  <Badge variant="success" className="text-body-s">
                    -{savedPercent}%
                  </Badge>
                )}
                <span className="text-muted-foreground text-body-s line-through">
                  {formatCurrency(originalTotal, currency, formatLocale)}
                </span>
              </span>
            )}
            <span
              className={cn(
                "text-body-l font-heavy",
                item.isManualPrice &&
                  item.product &&
                  originalTotal !== null &&
                  "text-reservation-confirmed-text",
              )}
            >
              {formatCurrency(item.totalPrice, currency, formatLocale)}
            </span>
          </span>
        </div>
      </div>

      {/* As a line of the creation's basket: its option(s) at the start, its
          quantity and the bin at the end, the price's link under the price. */}
      <div className="mt-l flex flex-wrap items-center gap-x-l gap-y-m">
        {options.length > 0 && (
          <div className="flex min-w-0 flex-wrap items-center gap-x-l gap-y-xs">
            {options.map((option) => (
              <span key={option.key} className="flex items-center gap-m text-body-m">
                <span className="text-muted-foreground">{option.label}</span>
                <span className="font-medium">{option.value}</span>
              </span>
            ))}
          </div>
        )}
        <div className="ml-auto flex items-center">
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
                    "text-muted-foreground ml-l shrink-0",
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
      </div>
      <div className="flex justify-end pr-[calc(var(--space-xxl)*1.75)] sm:pr-[calc(var(--space-xxl)*4/3)]">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-expanded={open}
          touch
          className="text-primary hover:text-primary -mr-l"
          onClick={() => setOpen((current) => !current)}
        >
          <PenLine data-slot="icon" className="size-4" />
          {tForm("priceOverride.dialogTitle")}
        </Button>
      </div>

      {/* The line's price, as the edit has always let it be typed: its unit
          price (and the lock that keeps it), its deposit, its total. */}
      {open && (
        <div className={cn(
          "flex flex-wrap items-start justify-between gap-x-xxl gap-y-l",
          "mt-l corner-m p-l",
          "bg-background",
        )}>
          <div className="space-y-xs">
            <p className="text-muted-foreground flex items-center gap-s text-body-s font-medium">
              {t("edit.unitPrice")}
              {item.tierLabel && !item.isManualPrice && (
                <Badge variant="success" size="xs" className="tabular-nums">
                  {item.tierLabel}
                </Badge>
              )}
            </p>
            <div className="flex items-center gap-xs">
              <InputPrice
                value={displayedUnitPrice}
                onValueCommitted={(price) =>
                  onPriceChange(item.id, price, displayedUnitPrice, item.displayPricingMode)
                }
                suffix={isFixedPrice ? currencySymbol : `${currencySymbol}/${unitLabel}`}
                ariaLabel={`${t("edit.unitPrice")}, ${item.productSnapshot.name}`}
                className={cn(
                  item.isManualPrice && "border-warning/30 bg-warning/10",
                )}
              />
              {/* A line whose product was deleted can be locked at its price, never unlocked. */}
              {(item.product || (item.productId && !item.isManualPrice)) && (
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        touch
                        aria-label={
                          item.isManualPrice ? t("edit.unlockPrice") : t("edit.lockPrice")
                        }
                        onClick={() =>
                          onToggleManualPrice(
                            item.id,
                            item.effectiveUnitPrice,
                            item.displayPricingMode,
                          )
                        }
                      />
                    }
                  >
                    {item.isManualPrice ? (
                      <Lock className="h-3.5 w-3.5 text-warning-ink" />
                    ) : (
                      <Unlock className="text-muted-foreground h-3.5 w-3.5" />
                    )}
                  </TooltipTrigger>
                  <TooltipContent>
                    {item.isManualPrice ? t("edit.unlockPrice") : t("edit.lockPrice")}
                  </TooltipContent>
                </Tooltip>
              )}
            </div>
          </div>

          <div className="space-y-xs">
            <p className="text-muted-foreground text-body-s font-medium">{t("edit.deposit")}</p>
            <InputPrice
              value={item.depositPerUnit}
              onValueCommitted={(depositPerUnit) => onDepositChange(item.id, depositPerUnit)}
              suffix={currencySymbol}
              ariaLabel={`${t("edit.deposit")}, ${item.productSnapshot.name}`}
            />
          </div>

          <div className="space-y-xs">
            <p className="text-muted-foreground text-body-s font-medium">{t("edit.total")}</p>
            <TotalPriceEditor
              value={item.totalPrice}
              savings={item.savings}
              isManual={item.isManualPrice}
              currencySymbol={currencySymbol}
              currency={currency}
              onChange={(totalPrice) =>
                onTotalPriceChange(item.id, totalPrice, item.totalPrice, item.displayPricingMode)
              }
              ariaLabel={`${tForm("customItem.totalPrice")}, ${item.productSnapshot.name}`}
            />
          </div>
        </div>
      )}
    </li>
  );
}
