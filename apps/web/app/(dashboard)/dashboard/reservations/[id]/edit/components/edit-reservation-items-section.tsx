"use client";

import { type ReactNode, useMemo } from "react";

import { Package, PenLine } from "lucide-react";
import { useTranslations } from "next-intl";

import type { PricingMode } from "@louez/types";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@louez/ui";
import type { StockQuantityLimit } from "@louez/utils";

import { ProductAddCombobox } from "@/components/dashboard/product-add-combobox";

import type { AvailabilityWarning, Product, ReservationCalculations } from "../types";

import { EditReservationItemCard } from "./edit-reservation-item-card";

interface EditReservationItemsSectionProps {
  /** The dates, first in the card: the prices and the stock read them. */
  period: ReactNode;
  calculations: ReservationCalculations;
  /** Per line id, the price it had before its savings, or null. */
  originalTotals: ReadonlyMap<string, number | null>;
  availabilityWarnings: AvailabilityWarning[];
  availableToAdd: Product[];
  availableQuantityByProduct: Map<string, StockQuantityLimit>;
  itemsCount: number;
  currencySymbol: string;
  /** The reservation's currency, the amounts shown in it. */
  currency: string;
  getDurationUnit: (mode: PricingMode) => string;
  onOpenCustomItemDialog: () => void;
  onAddProduct: (productId: string) => void;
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
 * The reservation's products, as a new reservation lays them out: the dates
 * first, how many items the basket holds, its lines, then the ways to add one.
 */
export function EditReservationItemsSection({
  period,
  calculations,
  originalTotals,
  availabilityWarnings,
  availableToAdd,
  availableQuantityByProduct,
  itemsCount,
  currencySymbol,
  currency,
  getDurationUnit,
  onOpenCustomItemDialog,
  onAddProduct,
  onQuantityChange,
  onPriceChange,
  onTotalPriceChange,
  onDepositChange,
  onToggleManualPrice,
  onRemoveItem,
}: EditReservationItemsSectionProps) {
  const t = useTranslations("dashboard.reservations");
  const tForm = useTranslations("dashboard.reservations.manualForm");
  const tCommon = useTranslations("common");

  // What the add sheet echoes back per row, so a tap has a visible answer even
  // though the item cards it updates sit behind the sheet on mobile.
  const selectedQuantityByProduct = useMemo(() => {
    const map = new Map<string, number>();

    for (const item of calculations.items) {
      if (!item.productId) continue;

      map.set(item.productId, (map.get(item.productId) ?? 0) + item.quantity);
    }

    return map;
  }, [calculations.items]);

  const unitCount = calculations.items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle render={<h2 />} className="flex items-center gap-m">
          <Package className="h-5 w-5" />
          {tForm("products")}
        </CardTitle>
        <CardDescription>{tForm("productsDescription")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-xxl">
        {period}

        <div className="space-y-l">
          <p className="text-body-m font-medium tabular-nums">
            {t("itemsCount", { count: unitCount })}
          </p>
          <ul className="min-w-0 space-y-l">
            {calculations.items.map((item) => (
              <EditReservationItemCard
                key={item.id}
                item={item}
                warning={availabilityWarnings.find(
                  (candidate) => candidate.productId === item.productId,
                )}
                originalTotal={originalTotals.get(item.id) ?? null}
                itemsCount={itemsCount}
                currencySymbol={currencySymbol}
                currency={currency}
                getDurationUnit={getDurationUnit}
                onQuantityChange={onQuantityChange}
                onPriceChange={onPriceChange}
                onTotalPriceChange={onTotalPriceChange}
                onDepositChange={onDepositChange}
                onToggleManualPrice={onToggleManualPrice}
                onRemoveItem={onRemoveItem}
              />
            ))}
          </ul>

          {/* The ways to add, closing the list as they do at creation: a
              product first, the custom item the quiet side door. */}
          <div className="flex flex-wrap items-center gap-m">
            {availableToAdd.length > 0 && (
              <ProductAddCombobox
                products={availableToAdd}
                availableQuantityByProduct={availableQuantityByProduct}
                onAddProduct={onAddProduct}
                placeholder={tForm("addProduct")}
                searchPlaceholder={t("edit.searchProductsPlaceholder", {
                  count: availableToAdd.length,
                })}
                emptyLabel={t("edit.noProductsFound")}
                unavailableLabel={t("edit.unavailableForPeriod")}
                availableLabel={tForm("available")}
                doneLabel={tCommon("done")}
                selectedQuantityByProduct={selectedQuantityByProduct}
                emphasis="link"
                // Its trigger is a Button without the touch prop: the same 44px target.
                className="min-w-0 pointer-coarse:h-11"
              />
            )}
            <Button
              type="button"
              variant="ghost"
              touch
              className="text-muted-foreground hover:text-foreground min-w-0 shrink"
              onClick={onOpenCustomItemDialog}
            >
              <PenLine data-slot="icon" className="size-4" />
              <span className="truncate">{tForm("customItem.button")}</span>
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
