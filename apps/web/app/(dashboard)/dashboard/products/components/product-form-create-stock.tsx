"use client";

import { useMemo } from "react";

import { useTranslations } from "next-intl";

import { InputQuantity, Label } from "@louez/ui";
import { SegmentedControl, SegmentedControlItem } from "@louez/ui/components/segmented-control";

import { UnitTrackingEditor } from "@/components/dashboard/unit-tracking-editor";

import { useProductKindLabels } from "../hooks/use-product-kind-labels";
import type { ProductFormComponentApi, ProductFormValues } from "../types";
import type { StockOption } from "../utils/util.product-kind-choices";
import { useStockOptionChooser } from "./product-form-stock-choice";
import { STOCK_OPTION_ICONS } from "./product-kind.constants";

type QuantityFieldMeta = {
  errorMap?: Record<string, unknown>;
};

const STOCK_OPTIONS = ["quantity", "units", "consumable", "untracked"] as const;

interface ProductFormCreateStockProps {
  form: ProductFormComponentApi;
  watchedValues: ProductFormValues;
  currency: string;
  disabled?: boolean;
  showValidationErrors?: boolean;
  /** The member may delete catalogue variants from the units editor. */
  canDelete?: boolean;
}

/**
 * A new product's « Exemplaires », the same layout in every mode: how its
 * stock is followed first, the four ways in view at once (a simple quantity
 * first, the one nine products in ten use); what the chosen way means is in
 * the label's « ? » and the page's help column. Below it, the chosen way's own
 * field: how many for a simple quantity or a consumable, the units list
 * (compact, framed) for per-unit tracking, nothing for untracked stock. The
 * stock menu's rules apply: a consumable
 * moves pricing to a flat rate, leaving unit tracking asks before dropping
 * the units entered.
 */
export const ProductFormCreateStock = ({
  form,
  watchedValues,
  currency,
  disabled = false,
  showValidationErrors = false,
  canDelete = false,
}: ProductFormCreateStockProps) => {
  const t = useTranslations("dashboard.products.form");
  const labels = useProductKindLabels();
  const { current, choose, noteFor, confirmDialog } = useStockOptionChooser({
    form,
    watchedValues,
    stockKindChangeBlockers: [],
  });

  // Typing a quantity clears the « required » error the last submit left on it.
  const setQuantity = (value: string) => {
    form.setFieldMeta("quantity", (prev: QuantityFieldMeta | undefined) => ({
      ...prev,
      errorMap: { ...prev?.errorMap, onSubmit: undefined },
    }));
    form.setFieldValue("quantity", value);
  };

  // "Vélo gravel VFD" → "VELO-": the suggested prefix of generated units.
  const defaultPrefix = useMemo(() => {
    const firstWord = (watchedValues.name || "")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .split(/\s+/)[0]
      .replace(/[^a-zA-Z0-9]/g, "")
      .toUpperCase()
      .slice(0, 6);
    return firstWord ? `${firstWord}-` : "";
  }, [watchedValues.name]);

  const description: Record<StockOption, string> = {
    quantity: t("unitTracking.modeQuantityDescription"),
    units: t("unitTracking.modeUnitsDescription"),
    consumable: t("stockKindConsumableDescription"),
    untracked: t("stockKindUntrackedDescription"),
  };
  const optionNotes = STOCK_OPTIONS.flatMap((option) => {
    if (option === current) return [];
    const note = noteFor(option, { withRemovals: true });
    return note ? [{ option, note }] : [];
  });
  // A simple quantity and a consumable are counted here; units count themselves.
  const countsHere = current === "quantity" || current === "consumable";

  return (
    <div className="space-y-xl">
      {/* How the stock is followed first, always in the same place, the four
          ways in view; what the chosen one means is in the « ? » and the help
          column, not a line. The chosen way's own field follows below it. */}
      <div className="flex flex-col items-start gap-m">
        <Label id="create-stock-mode" helper={description[current]}>
          {t("stockModeLabel")}
        </Label>
        <SegmentedControl<StockOption>
          fullWidth
          aria-labelledby="create-stock-mode"
          value={current}
          onValueChange={(option) => choose(option)}
          disabled={disabled}
          className="w-full max-sm:grid-flow-row max-sm:grid-cols-2"
        >
          {STOCK_OPTIONS.map((option) => {
            const Icon = STOCK_OPTION_ICONS[option];
            return (
              <SegmentedControlItem key={option} value={option}>
                <Icon aria-hidden className="size-3.5 shrink-0" />
                {labels.stock[option]}
              </SegmentedControlItem>
            );
          })}
        </SegmentedControl>
        {/* What another way would change, in words under the choice (not a
            tooltip a finger never sees): « Consommable — La tarification
            passera au forfait. » */}
        {optionNotes.length > 0 ? (
          <ul className="text-muted-foreground space-y-xxs text-body-s">
            {optionNotes.map(({ option, note }) => (
              <li key={option}>
                <span className="text-foreground font-medium">{labels.stock[option]}</span>
                {" — "}
                {note}
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      {/* A simple quantity and a consumable: how many. Large enough to tap:
          the + of the old field was the form's most shared friction. */}
      {countsHere ? (
        <div className="flex flex-col items-start gap-m">
          <Label htmlFor="create-stock-quantity">{t("unitTracking.quantityLabel")}</Label>
          <InputQuantity
            id="create-stock-quantity"
            touch
            className="[&_[data-slot=input-quantity-decrement]]:w-11 [&_[data-slot=input-quantity-group]]:h-11 [&_[data-slot=input-quantity-increment]]:w-11 [&_input]:w-14 [&_input]:text-body-l [&_input]:font-medium"
            value={parseInt(watchedValues.quantity || "1", 10) || 1}
            onChange={(next) => setQuantity(String(next))}
            min={1}
            disabled={disabled}
            ariaLabel={t("unitTracking.quantityLabel")}
          />
        </div>
      ) : null}

      {/* Per-unit tracking: its units, compact, in a light frame of their own. */}
      {current === "units" ? (
        <div className="bg-muted/60 corner-l edge-s p-l">
          <UnitTrackingEditor
            canDelete={canDelete}
            currency={currency}
            trackUnits
            bookingAttributeAxes={watchedValues.bookingAttributeAxes || []}
            onBookingAttributeAxesChange={(axes) =>
              form.setFieldValue("bookingAttributeAxes", axes)
            }
            units={watchedValues.units || []}
            onChange={(units) => form.setFieldValue("units", units)}
            quantity={watchedValues.quantity || "1"}
            onQuantityChange={setQuantity}
            defaultPrefix={defaultPrefix}
            disabled={disabled}
            showValidationErrors={showValidationErrors}
            compact
          />
        </div>
      ) : null}
      {confirmDialog}
    </div>
  );
};
