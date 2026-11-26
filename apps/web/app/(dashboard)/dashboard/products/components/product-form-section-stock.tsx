"use client";

import { useMemo } from "react";

import { useTranslations } from "next-intl";

import type { StockKindChangeBlocker } from "@louez/db";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  InputQuantity,
} from "@louez/ui";

import { UnitTrackingEditor } from "@/components/dashboard/unit-tracking-editor";

import { useChoiceStep } from "../hooks/use-choice-step";
import type { ProductFormComponentApi, ProductFormValues } from "../types";
import { getStockOption } from "../utils/util.product-kind-choices";
import { ProductFormCardNumber } from "./product-form-card-number";
import { ProductFormStockChoice } from "./product-form-stock-choice";
import { ProductFormStockSwitch } from "./product-form-stock-switch";
import { STOCK_OPTION_ICONS } from "./product-kind.constants";

type QuantityFieldMeta = {
  errorMap?: Record<string, unknown>;
};

interface ProductFormSectionStockProps {
  form: ProductFormComponentApi;
  productId?: string;
  stockKindChangeBlockers?: StockKindChangeBlocker[];
  watchedValues: ProductFormValues;
  currency: string;
  disabled?: boolean;
  showValidationErrors?: boolean;
  /** The member may delete catalog variants and their values. */
  canDelete?: boolean;
  /**
   * The product page (its Stock tab or « Gérer le stock » dialog): the way the
   * stock is followed is the card's first block, not a small header menu.
   */
  prominentMode?: boolean;
}

export function ProductFormSectionStock({
  form,
  productId,
  stockKindChangeBlockers = [],
  watchedValues,
  currency,
  disabled,
  showValidationErrors = false,
  canDelete = false,
  prominentMode = false,
}: ProductFormSectionStockProps) {
  const t = useTranslations("dashboard.products.form");

  // A new product opens on the stock choice (four cards), unless the form
  // already carries one; once answered, the header menu changes it in place.
  const step = useChoiceStep(
    Boolean(productId) ||
      (watchedValues.stockKind ?? "returnable") !== "returnable" ||
      Boolean(watchedValues.trackUnits) ||
      (watchedValues.units?.length ?? 0) > 0 ||
      (parseInt(watchedValues.quantity || "1", 10) || 1) > 1,
  );

  const option = getStockOption(watchedValues);
  // « Sans suivi » keeps its four cards: they are the answer, already prominent.
  const showsModeBlock = prominentMode && !step.isChoosing && option !== "untracked";
  const OptionIcon = STOCK_OPTION_ICONS[option];

  // Typing a quantity clears the « required » error the last submit left on it.
  const setQuantity = (value: string) => {
    form.setFieldMeta("quantity", (prev: QuantityFieldMeta | undefined) => ({
      ...prev,
      errorMap: { ...prev?.errorMap, onSubmit: undefined },
    }));
    form.setFieldValue("quantity", value);
  };

  // "Vélo gravel VFD" → "VELO-" : accent-stripped first word, used as the
  // suggested reference prefix for generated units.
  const defaultPrefix = useMemo(() => {
    const firstWord = (watchedValues.name || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .split(/\s+/)[0]
      .replace(/[^a-zA-Z0-9]/g, "")
      .toUpperCase()
      .slice(0, 6);
    return firstWord ? `${firstWord}-` : "";
  }, [watchedValues.name]);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ProductFormCardNumber value={3} />
          {t("stock")}
        </CardTitle>
        {showsModeBlock ? null : (
          <CardDescription className="max-sm:col-span-2">{t("stockKindQuestion")}</CardDescription>
        )}
        {/* On a phone the action box dissolves into the header grid, as on the
            pricing card: the answer beside the title, so the question keeps the
            card's width. On the product page of a product tracking units,
            this card is the « Gérer le stock » dialog. */}
        <CardAction className="flex min-w-0 flex-wrap items-center justify-end gap-2 max-sm:contents">
          {step.isChoosing || option === "untracked" || showsModeBlock ? null : (
            <div className="max-sm:col-start-2 max-sm:row-start-1">
              <ProductFormStockSwitch
                form={form}
                watchedValues={watchedValues}
                productId={productId}
                stockKindChangeBlockers={stockKindChangeBlockers}
                disabled={disabled}
              />
            </div>
          )}
        </CardAction>
      </CardHeader>

      {showsModeBlock ? (
        <CardContent className="mb-6">
          <ProductFormStockSwitch
            variant="block"
            form={form}
            watchedValues={watchedValues}
            productId={productId}
            stockKindChangeBlockers={stockKindChangeBlockers}
            disabled={disabled}
          />
        </CardContent>
      ) : null}

      {step.isChoosing ? (
        <CardContent>
          <ProductFormStockChoice
            form={form}
            watchedValues={watchedValues}
            productId={productId}
            stockKindChangeBlockers={stockKindChangeBlockers}
            showCurrent={step.isAnswered}
            disabled={disabled}
            invalid={showValidationErrors}
            onChosen={step.answer}
          />
        </CardContent>
      ) : option === "untracked" ? (
        // Nothing to fill in: the answer is the choice itself, so the four
        // cards stay, the chosen one ticked; they replace the header menu.
        <CardContent>
          <ProductFormStockChoice
            form={form}
            watchedValues={watchedValues}
            productId={productId}
            stockKindChangeBlockers={stockKindChangeBlockers}
            showCurrent
            disabled={disabled}
            invalid={false}
            onChosen={step.answer}
          />
        </CardContent>
      ) : option === "units" ? (
        <CardContent>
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
            productId={productId}
          />
        </CardContent>
      ) : (
        // One block for the one thing to set: the option's icon, the field's
        // name and what the count means for this option, the stepper on the
        // right — on the well tint of the app's insets, so the block reads against the white card.
        <CardContent>
          <div className="bg-well/70 flex flex-wrap items-center gap-x-4 max-sm:items-start gap-y-3 rounded-xl p-4">
            <span
              aria-hidden
              className="bg-background text-primary flex size-10 shrink-0 items-center justify-center rounded-lg shadow-xs"
            >
              <OptionIcon className="size-5" />
            </span>
            <div className="flex min-w-0 flex-1 basis-48 flex-col gap-0.5">
              <p className="text-sm font-semibold">
                {t("unitTracking.quantityLabel")}
              </p>
              <p className="text-muted-foreground text-sm">
                {option === "consumable"
                  ? t("consumableQuantityHelp")
                  : t("unitTracking.modeQuantityDescription")}
              </p>
            </div>
            <InputQuantity
              variant="field"
              className="max-sm:ms-14"
              value={parseInt(watchedValues.quantity || "1", 10) || 1}
              onChange={(next) => setQuantity(String(next))}
              min={1}
              disabled={disabled}
              ariaLabel={t("unitTracking.quantityLabel")}
            />
          </div>
        </CardContent>
      )}
    </Card>
  );
}
