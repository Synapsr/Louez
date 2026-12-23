"use client";

import { useId } from "react";
import { useLocale, useTranslations } from "next-intl";

import type { Rate } from "@louez/types";
import { formatCurrency } from "@louez/utils";

import { FormRadioCardGroup } from "@/components/form/form-radio-card-group";
import { useFormatLocale } from "@/hooks/use-format-locale";

import {
  formatPricingPreviewDuration,
  getPricingCalculationPreview,
} from "./util.pricing-calculation-preview";

interface PricingCalculationModeProps {
  basePrice: number;
  basePeriodMinutes: number;
  rates: Rate[];
  enforceStrictTiers: boolean;
  onChange: (enforceStrictTiers: boolean) => void;
  currency: string;
  disabled: boolean;
}

export const PricingCalculationMode = ({
  basePrice,
  basePeriodMinutes,
  rates,
  enforceStrictTiers,
  onChange,
  currency,
  disabled,
}: PricingCalculationModeProps) => {
  const t = useTranslations("dashboard.products.form.calculationMode");
  const locale = useLocale();
  const { intl: formatLocale } = useFormatLocale();
  const id = useId();
  const preview = getPricingCalculationPreview(
    basePrice,
    basePeriodMinutes,
    rates,
    enforceStrictTiers,
  );

  return (
    <fieldset className="mb-xxl space-y-l" disabled={disabled}>
      <legend id={id} className="text-body-m font-medium">
        {t("label")}
      </legend>
      <FormRadioCardGroup
        value={enforceStrictTiers ? "whole" : "prorated"}
        onChange={(value) => onChange(value === "whole")}
        options={(["whole", "prorated"] as const).map((mode) => ({
          value: mode,
          label: t(`${mode}.label`),
          description: t(`${mode}.${rates.length > 0 ? "tiersDescription" : "description"}`),
        }))}
        labelledBy={id}
        disabled={disabled}
        columns={2}
      />
      <div className="space-y-xs" aria-live="polite" aria-atomic="true">
        <p className="flex flex-wrap items-baseline justify-between gap-x-xl gap-y-xs text-body-m">
          <span className="text-muted-foreground">
            {t("example", {
              duration: formatPricingPreviewDuration(preview.durationMinutes, locale),
            })}
          </span>
          <span className="font-medium tabular-nums">
            {formatCurrency(preview.subtotal, currency, formatLocale)}
          </span>
        </p>
        <p className="text-muted-foreground text-body-s">
          {t("minimum", {
            price: formatCurrency(basePrice, currency, formatLocale),
            duration: formatPricingPreviewDuration(basePeriodMinutes, locale),
          })}
        </p>
      </div>
    </fieldset>
  );
};
