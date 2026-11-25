"use client";

import { useTranslations } from "next-intl";

import type { PricingKind } from "@louez/types";

import { PanelSegmentedControl } from "@/components/online-store/panel/panel-segmented-control";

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

  const choose = (kind: PricingKind) => {
    const impact = getPricingKindImpact(kind, context);
    if (impact.blockedByReservations) return;
    form.setFieldValue("pricingKind", kind);
    if (impact.switchesStockToQuantity) form.setFieldValue("stockKind", "returnable");
  };

  return (
    <PanelSegmentedControl<PricingKind>
      aria-label={t("pricingKindQuestion")}
      value={watchedValues.pricingKind ?? "duration"}
      onChange={choose}
      disabled={disabled}
      options={[
        {
          value: "duration",
          label: t("pricingKindDuration"),
          icon: PRICING_KIND_ICONS.duration,
          disabled: getPricingKindImpact("duration", context).blockedByReservations,
        },
        { value: "fixed", label: t("pricingKindFixed"), icon: PRICING_KIND_ICONS.fixed },
      ]}
    />
  );
};
