"use client";

import { useState } from "react";

import Link from "next/link";

import { useTranslations } from "next-intl";

import type { StockKindChangeBlocker } from "@louez/db";
import {
  Alert,
  AlertDescription,
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogIcon,
  AlertDialogTitle,
  AlertTitle,
  Button,
} from "@louez/ui";
import { ArrowRightIcon, InfoCircleIcon, TriangleAlertIcon } from "@louez/ui/icons";

import { getReservationDetailHref } from "@/lib/product-analytics/reservation-analytics";

import type { ProductFormComponentApi, ProductFormValues } from "../types";
import {
  type StockOption,
  getStockOption,
  getStockOptionFields,
  getStockOptionImpact,
} from "../utils/util.product-kind-choices";
import { ProductFormChoiceCard } from "./product-form-choice-card";
import { ProductFormKindExamplesDialog } from "./product-form-kind-examples-dialog";
import { ProductFormUnitsLearnMore } from "./product-form-units-learn-more";
import { STOCK_OPTION_ICONS } from "./product-kind.constants";

interface ProductFormStockChoiceProps {
  form: ProductFormComponentApi;
  watchedValues: ProductFormValues;
  productId?: string;
  stockKindChangeBlockers: StockKindChangeBlocker[];
  /** Marks the applied option; left off on a new product, where nothing has been chosen yet. */
  showCurrent: boolean;
  disabled?: boolean;
  invalid?: boolean;
  onChosen: () => void;
}

interface UseStockOptionChooserOptions {
  form: ProductFormComponentApi;
  watchedValues: ProductFormValues;
  stockKindChangeBlockers: StockKindChangeBlocker[];
  onChosen?: () => void;
}

/**
 * Choosing how the stock is followed, wherever it is chosen (the four cards of
 * a new product, the header menu once answered): what each option changes
 * elsewhere, the options held by reservations, and the confirmation before the
 * registered units are deleted. Render `confirmDialog` next to the control.
 */
export const useStockOptionChooser = ({
  form,
  watchedValues,
  stockKindChangeBlockers,
  onChosen,
}: UseStockOptionChooserOptions) => {
  const t = useTranslations("dashboard.products.form");
  const [pendingOption, setPendingOption] = useState<StockOption | null>(null);

  const current = getStockOption(watchedValues);
  const unitCount = watchedValues.units?.length ?? 0;
  const context = {
    current,
    pricingKind: watchedValues.pricingKind,
    stockKindLocked: stockKindChangeBlockers.length > 0,
    unitCount,
  };

  const apply = (option: StockOption) => {
    const impact = getStockOptionImpact(option, context);
    const fields = getStockOptionFields(option);
    if (impact.removesUnits) {
      form.setFieldValue("bookingAttributeAxes", []);
      form.setFieldValue("units", []);
    }
    if (impact.switchesToFixedPrice) form.setFieldValue("pricingKind", "fixed");
    form.setFieldValue("stockKind", fields.stockKind);
    form.setFieldValue("trackUnits", fields.trackUnits);
    onChosen?.();
  };

  const choose = (option: StockOption) => {
    const impact = getStockOptionImpact(option, context);
    if (impact.blockedByReservations) return;
    if (impact.removesUnits) {
      setPendingOption(option);
      return;
    }
    apply(option);
  };

  /** What choosing `option` changes elsewhere, or why it is out of reach.
   *  Deleting the registered units is said in the confirmation dialog; with
   *  `withRemovals`, on the option too (a new product's stock choice says
   *  every consequence in words, before the click). */
  const noteFor = (option: StockOption, { withRemovals = false } = {}) => {
    const impact = getStockOptionImpact(option, context);
    const notes = impact.blockedByReservations
      ? [t("stockOptionBlocked")]
      : [
          withRemovals && impact.removesUnits
            ? t("stockOptionRemovesUnits", { count: unitCount })
            : null,
          impact.switchesToFixedPrice ? t("stockKindConsumableSwitchesPricing") : null,
        ].filter((note): note is string => note !== null);
    return notes.length > 0 ? notes.join(" ") : undefined;
  };

  const isBlocked = (option: StockOption) =>
    getStockOptionImpact(option, context).blockedByReservations;

  const confirmDialog = (
    <AlertDialog
      open={pendingOption !== null}
      onOpenChange={(open) => {
        if (!open) setPendingOption(null);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogIcon tone="warning">
            <TriangleAlertIcon />
          </AlertDialogIcon>
          <AlertDialogTitle>{t("unitTracking.disableConfirm")}</AlertDialogTitle>
          <AlertDialogDescription>
            {t("stockOptionRemovesUnits", { count: unitCount })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter variant="stacked">
          <AlertDialogClose render={<Button variant="ghost" size="lg" />}>
            {t("unitTracking.cancel")}
          </AlertDialogClose>
          <AlertDialogClose
            render={<Button size="xl" />}
            onClick={() => {
              if (pendingOption) apply(pendingOption);
            }}
          >
            {t("unitTracking.confirm")}
          </AlertDialogClose>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  return { current, choose, noteFor, isBlocked, confirmDialog };
};

/**
 * How the product's stock is followed, as four cards. Each card says, before the
 * click, what the choice changes elsewhere: a consumable moves pricing to a flat
 * rate, leaving unit tracking deletes the registered units, and confirmed or
 * ongoing reservations keep the stock kind as it is.
 */
export const ProductFormStockChoice = ({
  form,
  watchedValues,
  productId,
  stockKindChangeBlockers,
  showCurrent,
  disabled = false,
  invalid = false,
  onChosen,
}: ProductFormStockChoiceProps) => {
  const t = useTranslations("dashboard.products.form");
  const { current, choose, noteFor, isBlocked, confirmDialog } = useStockOptionChooser({
    form,
    watchedValues,
    stockKindChangeBlockers,
    onChosen,
  });

  const cardProps = (option: StockOption) => ({
    note: noteFor(option),
    isCurrent: showCurrent && current === option,
    disabled: disabled || isBlocked(option),
    invalid,
    onSelect: () => choose(option),
  });

  return (
    <div className="space-y-l">
      {stockKindChangeBlockers.length > 0 ? (
        <Alert>
          <InfoCircleIcon />
          <AlertTitle>{t("stockKindChangeBlockedTitle")}</AlertTitle>
          <AlertDescription>
            <p>{t("stockKindChangeBlocked")}</p>
            <ul className="flex flex-wrap gap-s">
              {stockKindChangeBlockers.map((reservation) => (
                <li key={reservation.id}>
                  <Button
                    variant="outline"
                    size="xs"
                    render={
                      <Link
                        href={getReservationDetailHref(
                          reservation.id,
                          "product_detail",
                          productId ? `/dashboard/products/${productId}?tab=stock` : undefined,
                        )}
                      />
                    }
                  >
                    {t("stockKindBlockingReservation", { number: reservation.number })}
                    <ArrowRightIcon data-slot="icon" />
                  </Button>
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      ) : null}

      <div
        role="radiogroup"
        aria-label={t("stockKindQuestion")}
        className="grid gap-l sm:grid-cols-2"
      >
        <ProductFormChoiceCard
          icon={<STOCK_OPTION_ICONS.quantity />}
          title={t("unitTracking.modeQuantity")}
          description={t("unitTracking.modeQuantityDescription")}
          action={<ProductFormKindExamplesDialog axis="stock" value="quantity" />}
          {...cardProps("quantity")}
        />
        <ProductFormChoiceCard
          icon={<STOCK_OPTION_ICONS.units />}
          title={t("unitTracking.modeUnits")}
          description={t("unitTracking.modeUnitsDescription")}
          link={<ProductFormUnitsLearnMore />}
          action={<ProductFormKindExamplesDialog axis="stock" value="units" />}
          {...cardProps("units")}
        />
        <ProductFormChoiceCard
          icon={<STOCK_OPTION_ICONS.consumable />}
          title={t("stockKindConsumable")}
          description={t("stockKindConsumableDescription")}
          action={<ProductFormKindExamplesDialog axis="stock" value="consumable" />}
          {...cardProps("consumable")}
        />
        <ProductFormChoiceCard
          icon={<STOCK_OPTION_ICONS.untracked />}
          title={t("stockKindUntracked")}
          description={t("stockKindUntrackedDescription")}
          action={<ProductFormKindExamplesDialog axis="stock" value="untracked" />}
          {...cardProps("untracked")}
        />
      </div>

      {confirmDialog}
    </div>
  );
};
