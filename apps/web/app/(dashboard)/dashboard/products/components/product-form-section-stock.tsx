"use client";

import { useMemo } from "react";

import Link from "next/link";

import { useTranslations } from "next-intl";

import type { StockKindChangeBlocker } from "@louez/db";
import {
  Button,
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@louez/ui";
import { DatabaseIcon } from "@louez/ui/icons";

import { UnitTrackingEditor } from "@/components/dashboard/unit-tracking-editor";

import { useChoiceStep } from "../hooks/use-choice-step";
import type { ProductFormComponentApi, ProductFormValues } from "../types";
import { getStockOption } from "../utils/util.product-kind-choices";
import { ProductFormCardNumber } from "./product-form-card-number";
import { ProductFormStockChoice } from "./product-form-stock-choice";
import { ProductFormStockSwitch } from "./product-form-stock-switch";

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
}: ProductFormSectionStockProps) {
  const t = useTranslations("dashboard.products.form");
  const tInventory = useTranslations("dashboard.inventory.productScoped");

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
        <CardDescription className="max-sm:col-span-2">{t("stockKindQuestion")}</CardDescription>
        {/* On a phone the action box dissolves into the header grid, as on the
            pricing card: the answer beside the title, the inventory link on its
            own line, so the question keeps the card's width. */}
        <CardAction className="flex min-w-0 flex-wrap items-center justify-end gap-2 max-sm:contents">
          {step.isChoosing ? null : (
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
          {productId && option !== "untracked" && !step.isChoosing ? (
            <Button
              variant="outline"
              size="sm"
              className="max-sm:col-span-2 max-sm:mt-1.5 max-sm:justify-self-end"
              render={<Link href={`/dashboard/products/${productId}`} />}
            >
              <DatabaseIcon className="h-4 w-4" />
              {tInventory("openInventory")}
            </Button>
          ) : null}
        </CardAction>
      </CardHeader>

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
        // Nothing to fill in: what the answer means is the card's content.
        <CardContent>
          <p className="text-muted-foreground text-sm">{t("untrackedStockHelp")}</p>
        </CardContent>
      ) : (
        // The field names itself (« Quantité disponible »): no sentence above it
        // saying the same. A consumable's stock behaves differently, so that
        // one keeps its line, under the field as a help text.
        <CardContent className="space-y-2">
          <UnitTrackingEditor
            canDelete={canDelete}
            currency={currency}
            trackUnits={option === "units"}
            bookingAttributeAxes={watchedValues.bookingAttributeAxes || []}
            onBookingAttributeAxesChange={(axes) =>
              form.setFieldValue("bookingAttributeAxes", axes)
            }
            units={watchedValues.units || []}
            onChange={(units) => form.setFieldValue("units", units)}
            quantity={watchedValues.quantity || "1"}
            onQuantityChange={(value) => {
              form.setFieldMeta("quantity", (prev: QuantityFieldMeta | undefined) => ({
                ...prev,
                errorMap: { ...prev?.errorMap, onSubmit: undefined },
              }));
              form.setFieldValue("quantity", value);
            }}
            defaultPrefix={defaultPrefix}
            disabled={disabled}
            showValidationErrors={showValidationErrors}
            productId={productId}
          />
          {option === "consumable" ? (
            <p className="text-muted-foreground text-sm">{t("consumableQuantityHelp")}</p>
          ) : null}
        </CardContent>
      )}
    </Card>
  );
}
