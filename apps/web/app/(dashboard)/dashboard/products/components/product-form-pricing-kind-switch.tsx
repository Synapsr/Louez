"use client";

import { useTranslations } from "next-intl";

import type { PricingKind } from "@louez/types";

import { SegmentedControl, SegmentedControlItem } from "@louez/ui/components/segmented-control";

import type { ProductFormComponentApi, ProductFormValues } from "../types";
import { getPricingKindImpact } from "../utils/util.product-kind-choices";
import { PRICING_KIND_ICONS } from "./product-kind.constants";

interface ProductFormPricingKindSwitchProps {
  form: ProductFormComponentApi;
  watchedValues: ProductFormValues;
  stockKindLocked: boolean;
  disabled?: boolean;
}

/**
 * « À la durée | Forfait » once the pricing question is answered: the mode in
 * force reads at a glance, and the other is one click away. Same rules as the
 * choice cards (locked by reservations, consumable stock moved to quantity).
 */
export const ProductFormPricingKindSwitch = ({
  form,
  watchedValues,
  stockKindLocked,
  disabled = false,
}: ProductFormPricingKindSwitchProps) => {
  const t = useTranslations("dashboard.products.form");
  const context = { stockKind: watchedValues.stockKind, stockKindLocked };

  const DurationIcon = PRICING_KIND_ICONS.duration;
  const FixedIcon = PRICING_KIND_ICONS.fixed;

  const choose = (kind: PricingKind) => {
    const impact = getPricingKindImpact(kind, context);
    if (impact.blockedByReservations) return;
    form.setFieldValue("pricingKind", kind);
    if (impact.switchesStockToQuantity) form.setFieldValue("stockKind", "returnable");
  };

  return (
    <SegmentedControl<PricingKind>
      fullWidth
      aria-label={t("pricingKindQuestion")}
      value={watchedValues.pricingKind ?? "duration"}
      onValueChange={choose}
      disabled={disabled}
    >
      <SegmentedControlItem
        value="duration"
        disabled={getPricingKindImpact("duration", context).blockedByReservations}
      >
        <DurationIcon aria-hidden />
        {t("pricingKindDuration")}
      </SegmentedControlItem>
      <SegmentedControlItem value="fixed">
        <FixedIcon aria-hidden />
        {t("pricingKindFixed")}
      </SegmentedControlItem>
    </SegmentedControl>
  );
};
