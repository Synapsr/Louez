"use client";

import { useMemo, useState } from "react";

import {
  AlertTriangle,
  CalendarDays,
  Loader2,
  Package,
  PackageX,
  PenLine,
  ShoppingCart,
} from "lucide-react";
import { useTranslations } from "next-intl";

import type { PricingMode } from "@louez/types";
import {
  Alert,
  AlertDescription,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@louez/ui";
import type { StockQuantityLimit } from "@louez/utils";
import { formatCurrency } from "@louez/utils";

import { ProductAddCombobox } from "@/components/dashboard/product-add-combobox";
import { getDetailedDuration } from "@/lib/utils/duration";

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
import { NewReservationCustomItemRow } from "./new-reservation-custom-item-row";
import { NewReservationProductCard } from "./new-reservation-product-card";

interface NewReservationStepProductsProps {
  products: Product[];
  selectedProducts: SelectedProduct[];
  customItems: CustomItem[];
  tulipInsuranceMode: "required" | "optional" | "no_public";
  tulipInsuranceOptIn: boolean;
  tulipInsuranceAmount: number;
  isTulipInsuranceQuoteLoading: boolean;
  tulipInsuranceQuoteErrorMessage: string | null;
  startDate: Date | undefined;
  endDate: Date | undefined;
  availabilityWarnings: AvailabilityWarning[];
  periodAvailability: PeriodAvailability;
  hasSelectedPeriod: boolean;
  hasItems: boolean;
  addProduct: (productId: string, options?: { allowUnavailable?: boolean }) => void;
  updateQuantity: (lineId: string, delta: number) => void;
  updateSelectedAttributes: (lineId: string, axisKey: string, value: string | undefined) => void;
  removeSelectedProductLine: (lineId: string) => void;
  onOpenCustomItemDialog: () => void;
  updateCustomItemQuantity: (id: string, delta: number) => void;
  removeCustomItem: (id: string) => void;
  onTulipInsuranceOptInChange: (value: boolean) => void;
  openPriceOverrideDialog: (
    lineId: string,
    calculatedPrice: number,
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
  tulipInsuranceMode,
  tulipInsuranceOptIn,
  tulipInsuranceAmount,
  isTulipInsuranceQuoteLoading,
  tulipInsuranceQuoteErrorMessage,
  startDate,
  endDate,
  availabilityWarnings,
  periodAvailability,
  hasSelectedPeriod,
  hasItems,
  addProduct,
  updateQuantity,
  updateSelectedAttributes,
  removeSelectedProductLine,
  onOpenCustomItemDialog,
  updateCustomItemQuantity,
  removeCustomItem,
  onTulipInsuranceOptInChange,
  openPriceOverrideDialog,
  calculateDurationForMode,
  getProductPricingDetails,
  getCustomItemTotal,
}: NewReservationStepProductsProps) {
  const t = useTranslations("dashboard.reservations.manualForm");
  const tCommon = useTranslations("common");
  const tEdit = useTranslations("dashboard.reservations.edit");
  const [confirmUnavailableProductId, setConfirmUnavailableProductId] = useState<string | null>(
    null,
  );
  const confirmUnavailableProduct = confirmUnavailableProductId
    ? products.find((product) => product.id === confirmUnavailableProductId)
    : undefined;
  const isTulipInsuranceEnabledForReservation =
    tulipInsuranceMode === "required" || (tulipInsuranceMode === "optional" && tulipInsuranceOptIn);
  const visibleTulipInsuranceAmount = isTulipInsuranceEnabledForReservation
    ? tulipInsuranceAmount
    : 0;
  // Clicking an add action before the period is chosen says why nothing was added.
  const [showPeriodFirst, setShowPeriodFirst] = useState(false);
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
        productCapacity === null
          ? null
          : Math.max(0, productCapacity - selectedQuantity),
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
      map.set(product.id, formatCurrency(getProductPricingDetails(product).lineSubtotal));
    }

    return map;
  }, [getProductPricingDetails, hasSelectedPeriod, products]);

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

    setShowPeriodFirst(true);
    focusMissingDateField();
    return false;
  };

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Package className="h-5 w-5" />
            {t("products")}
          </CardTitle>
          <CardDescription>{t("productsDescription")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:justify-between">
            {!hasSelectedPeriod && (hasItems || showPeriodFirst) ? (
              <p role="status" className="text-sm text-amber-700 dark:text-amber-400">
                {t("customItem.selectPeriodFirst")}
              </p>
            ) : (
              <span />
            )}
            {/* One row at every width. The custom item is the side door, so it
                takes what its label needs and never more than half; the product
                picker gets the rest. */}
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                className="min-w-0 shrink max-sm:max-w-[50%]"
                onClick={() => {
                  if (guardPeriodSelected()) {
                    onOpenCustomItemDialog();
                  }
                }}
              >
                <PenLine data-slot="icon" className="size-4" />
                <span className="truncate">{t("customItem.button")}</span>
              </Button>
              {products.length > 0 && (
                <ProductAddCombobox
                  products={products}
                  availableQuantityByProduct={availableQuantityByProduct}
                  onAddProduct={handleAddFromCombobox}
                  placeholder={tEdit("addItem")}
                  searchPlaceholder={tEdit("searchProductsPlaceholder", {
                    count: products.length,
                  })}
                  emptyLabel={tEdit("noProductsFound")}
                  unavailableLabel={tEdit("unavailableForPeriod")}
                  availableLabel={t("available")}
                  doneLabel={tCommon("done")}
                  selectedQuantityByProduct={selectedQuantityByProduct}
                  priceLabelByProduct={priceLabelByProduct}
                  onBeforeOpen={guardPeriodSelected}
                  className="min-w-0 flex-1"
                />
              )}
            </div>
          </div>

          {(selectedProductCards.length > 0 || customItems.length > 0) && (
            <ul className="min-w-0 space-y-3">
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
                  addProduct={addProduct}
                  updateQuantity={updateQuantity}
                  updateSelectedAttributes={updateSelectedAttributes}
                  removeSelectedProductLine={removeSelectedProductLine}
                  openPriceOverrideDialog={openPriceOverrideDialog}
                  getProductPricingDetails={getProductPricingDetails}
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
                  onRemove={() => removeCustomItem(item.id)}
                />
              ))}
            </ul>
          )}

          {selectedProducts.length === 0 && customItems.length === 0 && (
            <div className="py-8 text-center">
              {!hasSelectedPeriod ? (
                <>
                  <CalendarDays className="text-primary mx-auto mb-4 h-12 w-12" />
                  <p className="font-medium">{t("selectPeriod")}</p>
                  <p className="text-muted-foreground mt-1 text-sm">{t("periodStepDescription")}</p>
                  <Button type="button" className="mt-4" onClick={focusMissingDateField}>
                    <CalendarDays data-slot="icon" className="size-4" />
                    {t("selectPeriod")}
                  </Button>
                </>
              ) : (
                <>
                  <ShoppingCart className="text-muted-foreground mx-auto mb-4 h-12 w-12" />
                  <p className="text-muted-foreground">{t("noProducts")}</p>
                  <p className="text-muted-foreground mt-1 text-sm">{t("noProductsHint")}</p>
                  {products.length > 0 && (
                    <div className="mt-4 flex justify-center">
                      <ProductAddCombobox
                        products={products}
                        availableQuantityByProduct={availableQuantityByProduct}
                        onAddProduct={handleAddFromCombobox}
                        placeholder={t("addProduct")}
                        searchPlaceholder={tEdit("searchProductsPlaceholder", {
                          count: products.length,
                        })}
                        emptyLabel={tEdit("noProductsFound")}
                        unavailableLabel={tEdit("unavailableForPeriod")}
                        availableLabel={t("available")}
                        doneLabel={tCommon("done")}
                        selectedQuantityByProduct={selectedQuantityByProduct}
                        priceLabelByProduct={priceLabelByProduct}
                      />
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {availabilityWarnings.length > 0 && (
            <div className="space-y-2">
              {availabilityWarnings.map((warning) => (
                <Alert
                  key={warning.productId}
                  className="border-amber-200 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/30"
                >
                  <PackageX className="h-4 w-4 text-amber-600 dark:text-amber-500" />
                  <AlertDescription className="ml-2">
                    <div className="flex flex-col gap-0.5">
                      <span className="font-medium text-amber-800 dark:text-amber-200">
                        {t("warnings.productConflict", {
                          name: warning.productName,
                        })}
                      </span>
                      <span className="text-sm text-amber-700 dark:text-amber-300">
                        {t("warnings.productConflictDetails", {
                          requested: warning.requestedQuantity,
                          available: warning.availableQuantity,
                        })}
                      </span>
                      {(warning.turnoverBufferMinutes ?? 0) > 0 && (
                        <span className="text-sm text-amber-700 dark:text-amber-300">
                          {t("warnings.turnoverBufferConflictDetails", {
                            duration: warning.turnoverBufferMinutes ?? 0,
                          })}
                        </span>
                      )}
                    </div>
                  </AlertDescription>
                </Alert>
              ))}
              <p className="text-muted-foreground flex items-center gap-1 text-xs">
                <AlertTriangle className="h-3 w-3" />
                {t("warnings.conflictCanContinue")}
              </p>
            </div>
          )}

          {/* The amounts live in the summary only: one subtotal, one deposit,
              one total on the page. The insurance choice stays with the items. */}
          {hasItems && tulipInsuranceMode !== "no_public" && (
            <div className="bg-muted/40 rounded-xl p-4">
              <p className="text-sm font-medium">{t("tulipInsurance.title")}</p>
              <p className="text-muted-foreground mt-1 text-xs">
                {t("tulipInsurance.appliesMappedProducts")}
              </p>

              {tulipInsuranceMode === "required" ? (
                <p className="mt-3 text-sm font-medium text-emerald-700">
                  {t("tulipInsurance.required")}
                </p>
              ) : (
                <div className="mt-3 flex items-center space-x-2">
                  <Checkbox
                    id="manual-form-tulip-insurance-opt-in"
                    checked={tulipInsuranceOptIn}
                    onCheckedChange={(checked) => onTulipInsuranceOptInChange(checked === true)}
                  />
                  <label
                    htmlFor="manual-form-tulip-insurance-opt-in"
                    className="cursor-pointer text-sm"
                  >
                    {t("tulipInsurance.optionalLabel")}
                  </label>
                </div>
              )}

              {isTulipInsuranceEnabledForReservation && (
                <div className="mt-3 space-y-2">
                  {isTulipInsuranceQuoteLoading ? (
                    <div className="text-muted-foreground flex items-center gap-2 text-xs">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      <span>{t("tulipInsurance.calculating")}</span>
                    </div>
                  ) : visibleTulipInsuranceAmount > 0 ? (
                    <p className="text-muted-foreground text-xs font-medium">
                      {t("tulipInsurance.estimatedAmount", {
                        amount: formatCurrency(visibleTulipInsuranceAmount),
                      })}
                    </p>
                  ) : null}

                  {tulipInsuranceQuoteErrorMessage && (
                    <Alert variant="warning">
                      <AlertTriangle className="h-4 w-4" />
                      <AlertDescription className="ml-2 text-xs">
                        {t("tulipInsurance.previewUnavailable")}{" "}
                        {tulipInsuranceQuoteErrorMessage}
                      </AlertDescription>
                    </Alert>
                  )}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={confirmUnavailableProductId !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmUnavailableProductId(null);
        }}
      >
        <DialogPopup className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="text-destructive h-5 w-5" />
              {t("addUnavailable.title")}
            </DialogTitle>
            <DialogDescription>
              {t("addUnavailable.description", {
                name: confirmUnavailableProduct?.name ?? "",
              })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              variant="outline"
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
