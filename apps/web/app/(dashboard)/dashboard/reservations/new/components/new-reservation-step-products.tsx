"use client";

import { useMemo, useState } from "react";

import { AlertTriangle, PackageX, ShoppingCart } from "lucide-react";
import { useTranslations } from "next-intl";

import type { PricingMode } from "@louez/types";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Button,
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@louez/ui";
import { WarningFillIcon } from "@louez/ui/icons/fill";
import type { StockQuantityLimit } from "@louez/utils";
import { cn } from "@louez/utils";

import { getDetailedDuration } from "@/lib/utils/duration";
import { useFormatMoney } from "@/hooks/use-format-money";

import type { PeriodAvailability } from "../hooks/use-new-reservation-warnings";
import { useReservationDurationLabel } from "../hooks/use-reservation-duration-label";
import type {
  AvailabilityWarning,
  CustomItem,
  Product,
  ProductPricingDetails,
  SelectedProduct,
} from "../types";
import { buildProductCombinations } from "../utils/variant-lines";
import { ReservationAddActions } from "./new-reservation-add-actions";
import { NewReservationCustomItemRow } from "./new-reservation-custom-item-row";
import { ReservationLineList } from "./new-reservation-line-card";
import { NewReservationProductCard } from "./new-reservation-product-card";
import { type NewReservationTulipInsurance } from "./new-reservation-tulip-insurance";
import { ReservationBlock } from "./new-reservation-section";

interface NewReservationStepProductsProps {
  products: Product[];
  selectedProducts: SelectedProduct[];
  customItems: CustomItem[];
  /** Tulip insurance, product by product (null-free: no insurable product shows nothing). */
  tulipInsurance: NewReservationTulipInsurance;
  startDate: Date | undefined;
  endDate: Date | undefined;
  /** The reservation does not bill its pickup day. */
  pickupDayUnbilled: boolean;
  availabilityWarnings: AvailabilityWarning[];
  periodAvailability: PeriodAvailability;
  hasSelectedPeriod: boolean;
  hasItems: boolean;
  addProduct: (productId: string, options?: { allowUnavailable?: boolean }) => void;
  updateQuantity: (lineId: string, delta: number) => void;
  updateSelectedAttributes: (lineId: string, axisKey: string, value: string | undefined) => void;
  removeSelectedProductLine: (lineId: string) => void;
  onAddCustomItem: () => void;
  onEditCustomItem: (item: CustomItem) => void;
  updateCustomItemQuantity: (id: string, delta: number) => void;
  removeCustomItem: (id: string) => void;
  openPriceOverrideDialog: (
    lines: Array<{ lineId: string; calculatedPrice: number }>,
    pricingMode: PricingMode,
    duration: number,
    quantity: number,
    pricingNote?: string,
  ) => void;
  calculateDurationForMode: (startDate: Date, endDate: Date, mode: PricingMode) => number;
  getProductPricingDetails: (
    product: Product,
    selectedItem?: SelectedProduct,
  ) => ProductPricingDetails;
  getCustomItemTotal: (item: CustomItem) => number;
}

export function NewReservationStepProducts({
  products,
  selectedProducts,
  customItems,
  tulipInsurance,
  startDate,
  endDate,
  pickupDayUnbilled,
  availabilityWarnings,
  periodAvailability,
  hasSelectedPeriod,
  hasItems,
  addProduct,
  updateQuantity,
  updateSelectedAttributes,
  removeSelectedProductLine,
  onAddCustomItem,
  onEditCustomItem,
  updateCustomItemQuantity,
  removeCustomItem,
  openPriceOverrideDialog,
  calculateDurationForMode,
  getProductPricingDetails,
  getCustomItemTotal,
}: NewReservationStepProductsProps) {
  const t = useTranslations("dashboard.reservations.manualForm");
  const tCommon = useTranslations("common");
  const tReservations = useTranslations("dashboard.reservations");
  const formatMoney = useFormatMoney();
  const [confirmUnavailableProductId, setConfirmUnavailableProductId] = useState<string | null>(
    null,
  );
  const confirmUnavailableProduct = confirmUnavailableProductId
    ? products.find((product) => product.id === confirmUnavailableProductId)
    : undefined;
  const durationLabel = useReservationDurationLabel(
    startDate && endDate && endDate > startDate ? getDetailedDuration(startDate, endDate) : null,
    0,
  );

  // Only products that already have a selected line render as cards; the
  // catalog itself is browsed through the add-item combobox.
  const selectedProductCards = useMemo(
    () =>
      products.filter((product) => selectedProducts.some((line) => line.productId === product.id)),
    [products, selectedProducts],
  );

  const availableQuantityByProduct = useMemo(() => {
    const map = new Map<string, StockQuantityLimit>();

    for (const product of products) {
      const selectedQuantity = selectedProducts
        .filter((line) => line.productId === product.id)
        .reduce((sum, line) => sum + line.quantity, 0);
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

      map.set(
        product.id,
        productCapacity === null ? null : Math.max(0, productCapacity - selectedQuantity),
      );
    }

    return map;
  }, [products, selectedProducts, periodAvailability, hasSelectedPeriod]);

  // What the add sheet echoes back per row, so a tap has a visible answer even
  // though the product cards it updates sit behind the sheet on mobile.
  const selectedQuantityByProduct = useMemo(() => {
    const map = new Map<string, number>();

    for (const line of selectedProducts) {
      map.set(line.productId, (map.get(line.productId) ?? 0) + line.quantity);
    }

    return map;
  }, [selectedProducts]);

  // What one unit costs for the chosen period, so the picker answers "how much?" too.
  const priceLabelByProduct = useMemo(() => {
    const map = new Map<string, string>();
    if (!hasSelectedPeriod) return map;

    for (const product of products) {
      map.set(product.id, formatMoney(getProductPricingDetails(product).lineSubtotal));
    }

    return map;
  }, [formatMoney, getProductPricingDetails, hasSelectedPeriod, products]);

  const handleAddFromCombobox = (productId: string) => {
    const remaining = availableQuantityByProduct.get(productId);
    if (remaining !== null && (remaining === undefined || remaining <= 0)) {
      setConfirmUnavailableProductId(productId);
      return;
    }

    addProduct(productId);
  };

  // Adding items requires a rental period: instead of disabling the actions,
  // clicking them guides the user to the first missing date field.
  const focusMissingDateField = () => {
    const targetId = !startDate ? "reservation-start-date" : "reservation-end-date";
    const element = document.getElementById(targetId);
    if (!element) return;

    element.focus({ preventScroll: true });
    element.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const guardPeriodSelected = () => {
    if (hasSelectedPeriod) return true;

    focusMissingDateField();
    return false;
  };

  // The same two actions as on the edit page: adding a product leads (filled
  // when it is the next thing asked, in the empty basket), the custom item
  // stays the quiet side door.
  const renderAddActions = (emphasis: "outline" | "primary") => (
    <ReservationAddActions
      products={products}
      availableQuantityByProduct={availableQuantityByProduct}
      onAddProduct={handleAddFromCombobox}
      onAddCustomItem={onAddCustomItem}
      selectedQuantityByProduct={selectedQuantityByProduct}
      priceLabelByProduct={priceLabelByProduct}
      onBeforeOpen={guardPeriodSelected}
      emphasis={emphasis}
    />
  );
  const itemCount =
    selectedProducts.reduce((sum, line) => sum + line.quantity, 0) +
    customItems.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <>
      <ReservationBlock id="section-products" title={t("sections.what")}>
        <div className="space-y-xxl">
          {/* With items in the basket, how many it holds heads the list and
              the add actions close it. Empty, they are the empty state's. */}
          {hasItems && (
            <div className="space-y-l">
              <p className="text-body-m font-medium tabular-nums">
                {tReservations("itemsCount", { count: itemCount })}
              </p>
              <ReservationLineList>
                {selectedProductCards.map((product) => (
                  <NewReservationProductCard
                    key={product.id}
                    product={product}
                    productLines={selectedProducts.filter((line) => line.productId === product.id)}
                    periodAvailability={periodAvailability}
                    hasSelectedPeriod={hasSelectedPeriod}
                    startDate={startDate}
                    endDate={endDate}
                    durationLabel={durationLabel}
                    pickupDayUnbilled={pickupDayUnbilled}
                    addProduct={addProduct}
                    updateQuantity={updateQuantity}
                    updateSelectedAttributes={updateSelectedAttributes}
                    removeSelectedProductLine={removeSelectedProductLine}
                    openPriceOverrideDialog={openPriceOverrideDialog}
                    getProductPricingDetails={getProductPricingDetails}
                    insurance={
                      product.tulipInsurable
                        ? {
                            insured: tulipInsurance.isInsured(product.id),
                            locked: !tulipInsurance.canChoose,
                            onToggle: () => tulipInsurance.onToggle(product.id),
                          }
                        : undefined
                    }
                  />
                ))}
                {customItems.map((item) => (
                  <NewReservationCustomItemRow
                    key={item.id}
                    item={item}
                    duration={
                      startDate && endDate
                        ? calculateDurationForMode(startDate, endDate, item.pricingMode)
                        : 0
                    }
                    total={getCustomItemTotal(item)}
                    onQuantityChange={(delta) => updateCustomItemQuantity(item.id, delta)}
                    onEdit={() => onEditCustomItem(item)}
                    onRemove={() => removeCustomItem(item.id)}
                  />
                ))}
              </ReservationLineList>
              {renderAddActions("outline")}
              {!hasSelectedPeriod && (
                <p role="status" className="text-body-m text-warning-ink">
                  {t("customItem.selectPeriodFirst")}
                </p>
              )}
            </div>
          )}

          {/* The empty basket asks for the next step: what to do, then the
              button that does it. */}
          {!hasItems && (
            <div className="bg-muted corner-l px-xxl py-[calc(var(--space-xxl)*4/3)] text-center">
              <span
                className={cn(
                  "flex size-11 items-center justify-center",
                  "mx-auto mb-l corner-full",
                  "bg-muted text-foreground",
                )}
              >
                <ShoppingCart className="size-5" />
              </span>
              {/* Before the dates, the same button: it leads to the first date missing. */}
              <p className="font-medium">
                {hasSelectedPeriod ? t("noProductsHint") : t("customItem.selectPeriodFirst")}
              </p>
              <div className="mt-xl flex justify-center">{renderAddActions("primary")}</div>
            </div>
          )}

          {availabilityWarnings.length > 0 && (
            <div className="space-y-m">
              {availabilityWarnings.map((warning) => (
                <Alert key={warning.productId} variant="warning">
                  <PackageX />
                  <AlertTitle>
                    {t("warnings.productConflict", {
                      name: warning.productName,
                    })}
                  </AlertTitle>
                  <AlertDescription>
                    <div className="flex flex-col gap-xxs">
                      <span>
                        {t("warnings.productConflictDetails", {
                          requested: warning.requestedQuantity,
                          available: warning.availableQuantity,
                        })}
                      </span>
                      {(warning.turnoverBufferMinutes ?? 0) > 0 && (
                        <span>
                          {t("warnings.turnoverBufferConflictDetails", {
                            duration: warning.turnoverBufferMinutes ?? 0,
                          })}
                        </span>
                      )}
                    </div>
                  </AlertDescription>
                </Alert>
              ))}
              <p className="text-muted-foreground flex items-center gap-xs text-body-s">
                <AlertTriangle className="h-3 w-3" />
                {t("warnings.conflictCanContinue")}
              </p>
            </div>
          )}
        </div>
      </ReservationBlock>

      <Dialog
        open={confirmUnavailableProductId !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmUnavailableProductId(null);
        }}
      >
        <DialogPopup className="sm:max-w-md">
          <DialogHeader sky="lagon" layout="hero" heroKey={<WarningFillIcon />}>
            <DialogTitle>{t("addUnavailable.title")}</DialogTitle>
            <DialogDescription>
              {t("addUnavailable.description", {
                name: confirmUnavailableProduct?.name ?? "",
              })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              data-dismiss
              type="button"
              variant="ghost"
              onClick={() => setConfirmUnavailableProductId(null)}
            >
              {tCommon("cancel")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                if (confirmUnavailableProductId) {
                  addProduct(confirmUnavailableProductId, { allowUnavailable: true });
                }
                setConfirmUnavailableProductId(null);
              }}
            >
              {t("addUnavailable.confirm")}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </>
  );
}
