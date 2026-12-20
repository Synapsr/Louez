"use client";

import { type ComponentProps, type ReactNode, useMemo } from "react";

import { useTranslations } from "next-intl";

import type { PricingMode } from "@louez/types";
import type { StockQuantityLimit } from "@louez/utils";

import { ReservationAddActions } from "../../../new/components/new-reservation-add-actions";
import { ReservationLineList } from "../../../new/components/new-reservation-line-card";
import { ReadingSection } from "../../reservation-reading-sections";
import type {
  AvailabilityWarning,
  CalculatedEditableItem,
  Product,
  ReservationCalculations,
} from "../types";

import { EditReservationItemCard } from "./edit-reservation-item-card";

type LineInsurance = ComponentProps<typeof EditReservationItemCard>["insurance"];

interface EditReservationItemsSectionProps {
  /** The dates, first in the card: the prices and the stock read them. */
  period: ReactNode;
  calculations: ReservationCalculations;
  /** Per line id, the price it had before its savings, or null. */
  originalTotals: ReadonlyMap<string, number | null>;
  availabilityWarnings: AvailabilityWarning[];
  availableToAdd: Product[];
  availableQuantityByProduct: Map<string, StockQuantityLimit>;
  /** What one unit of each product costs for the dates, shown in the catalogue. */
  priceLabelByProduct: Map<string, string>;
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
  /** The Tulip insurance chip of a line, when its product is insurable. */
  getLineInsurance?: (item: CalculatedEditableItem) => LineInsurance;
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
  priceLabelByProduct,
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
  getLineInsurance,
}: EditReservationItemsSectionProps) {
  const t = useTranslations("dashboard.reservations");
  const tForm = useTranslations("dashboard.reservations.manualForm");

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
    <ReadingSection title={tForm("products")}>
      <div className="space-y-xxl">
        {period}

        <div className="space-y-l">
          <p className="text-body-m font-medium tabular-nums">
            {t("itemsCount", { count: unitCount })}
          </p>
          <ReservationLineList>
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
                insurance={getLineInsurance?.(item)}
              />
            ))}
          </ReservationLineList>

          {/* The ways to add, closing the list: the same actions as at creation. */}
          <ReservationAddActions
            products={availableToAdd}
            availableQuantityByProduct={availableQuantityByProduct}
            onAddProduct={onAddProduct}
            onAddCustomItem={onOpenCustomItemDialog}
            selectedQuantityByProduct={selectedQuantityByProduct}
            priceLabelByProduct={priceLabelByProduct}
            emphasis="outline"
          />
        </div>
      </div>
    </ReadingSection>
  );
}
