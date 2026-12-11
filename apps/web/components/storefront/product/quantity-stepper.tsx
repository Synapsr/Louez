"use client";

import { useTranslations } from "next-intl";

import { InputQuantity, Label } from "@louez/ui";
import type { StockQuantityLimit } from "@louez/utils";

interface QuantityStepperProps {
  value: number;
  /** `null` when stock is not tracked. */
  max: StockQuantityLimit;
  onChange: (value: number) => void;
  disabled?: boolean;
  /** Replaces the default "N available" caption. */
  hint?: string;
}

/** Quantity row: label, 44 px stepper on touch screens, units left as a caption. */
export const QuantityStepper = ({ value, max, onChange, disabled, hint }: QuantityStepperProps) => {
  const t = useTranslations("storefront.product");
  const caption = hint ?? (max === null ? null : t("availableCount", { count: max }));

  return (
    <div className="flex items-center justify-between gap-xl">
      <div className="flex min-w-0 flex-col gap-xxs">
        <Label className="text-body-m font-medium">{t("quantity")}</Label>
        {caption ? <span className="text-body-s text-muted-foreground">{caption}</span> : null}
      </div>
      <InputQuantity
        value={value}
        onChange={onChange}
        min={1}
        max={max === null ? undefined : Math.max(1, max)}
        disabled={disabled}
        bare
        ariaLabel={t("quantity")}
        touch
      />
    </div>
  );
};
