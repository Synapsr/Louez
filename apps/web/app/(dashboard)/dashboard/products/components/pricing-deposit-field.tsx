"use client";

import { useTranslations } from "next-intl";

import type { ProductFormComponentApi } from "../types";

interface PricingDepositFieldProps {
  form: ProductFormComponentApi;
  currencySymbol: string;
}

/** The deposit is a rental condition: it stays in view under the rates, never folded. */
export const PricingDepositField = ({ form, currencySymbol }: PricingDepositFieldProps) => {
  const t = useTranslations("dashboard.products.form");

  return (
    <div className="flex flex-wrap items-end gap-x-3 gap-y-1.5">
      <div className="w-36">
        <form.AppField name="deposit">
          {(field) => (
            <field.Input
              label={t("deposit")}
              suffix={currencySymbol}
              placeholder={t("depositPlaceholder")}
            />
          )}
        </form.AppField>
      </div>
      <p className="text-muted-foreground pb-2.5 text-xs">{t("depositHelp")}</p>
    </div>
  );
};
