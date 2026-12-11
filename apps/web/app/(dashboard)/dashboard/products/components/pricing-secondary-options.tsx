"use client";

import { ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";

import { Collapsible, CollapsiblePanel, CollapsibleTrigger, Input, Label, Switch } from "@louez/ui";

import type { ProductFormComponentApi, ProductFormValues } from "../types";

/**
 * VAT, set once and rarely revisited, folds under the rates, and only when the
 * store charges VAT (the deposit, a rental condition, stays in view: see
 * PricingDepositField). The switch is bound by hand rather than through
 * `field.Switch`, whose full-width bordered card boxes its own label in a
 * footer this compact.
 */
export function PricingSecondaryOptions({
  form,
  watchedValues,
  storeTaxEnabled,
  storeTaxRate,
}: {
  form: ProductFormComponentApi;
  watchedValues: ProductFormValues;
  storeTaxEnabled: boolean;
  storeTaxRate?: number;
}) {
  const t = useTranslations("dashboard.products.form");
  const inherits = watchedValues.taxSettings?.inheritFromStore ?? true;

  if (!storeTaxEnabled) return null;

  return (
    <Collapsible className="edge-t-s">
      <CollapsibleTrigger className="text-muted-foreground hover:text-foreground group flex w-full items-center gap-s py-l text-body-m transition-colors">
        <ChevronDown className="h-4 w-4 transition-transform group-data-panel-open:rotate-180" />
        {t("vatLabel")}
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <div className="flex min-h-8.5 flex-wrap items-center gap-x-xl gap-y-m pt-xs pb-m">
          <form.Field name="taxSettings.inheritFromStore">
            {(field) => (
              <Label className="flex cursor-pointer items-center gap-l text-body-m font-regular">
                <Switch
                  checked={field.state.value ?? true}
                  onCheckedChange={(checked: boolean) => field.handleChange(checked)}
                />
                {t("inheritTaxDescription", { rate: storeTaxRate ?? 0 })}
              </Label>
            )}
          </form.Field>

          {!inherits && (
            <form.Field name="taxSettings.customRate">
              {(field) => (
                <div className="relative w-24">
                  <Input
                    type="number"
                    min="0"
                    max="100"
                    step="any"
                    placeholder="20"
                    className="pr-[calc(var(--space-xxl)*1.25)]"
                    aria-label={t("customTaxRate")}
                    value={field.state.value ?? ""}
                    onChange={(event) =>
                      field.handleChange(
                        event.target.value ? parseFloat(event.target.value) : undefined,
                      )
                    }
                    onBlur={field.handleBlur}
                  />
                  <span className="text-muted-foreground pointer-events-none absolute inset-y-0 right-2.5 z-10 flex items-center text-body-s">
                    %
                  </span>
                </div>
              )}
            </form.Field>
          )}
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
}
