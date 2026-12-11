"use client";

import { useTranslations } from "next-intl";

import { Label } from "@louez/ui";

import type { ProductFormComponentApi } from "../types";

interface PricingDepositFieldProps {
  form: ProductFormComponentApi;
  currencySymbol: string;
}

/**
 * The deposit is a rental condition: it stays in view under the rates, never
 * folded. Read as every field: label (« optionnel » beside it, as in the
 * delivery settings), the field, then what it does.
 */
export const PricingDepositField = ({ form, currencySymbol }: PricingDepositFieldProps) => {
  const t = useTranslations("dashboard.products.form");
  const tCommon = useTranslations("common");

  return (
    <div className="flex min-w-0 flex-col gap-m">
      {/* The field's id is its name: the label points at it. */}
      <Label htmlFor="deposit">
        {t("deposit")}{" "}
        <span className="text-muted-foreground text-body-s font-regular">
          ({tCommon("optional")})
        </span>
      </Label>
      <form.AppField name="deposit">
        {(field) => <field.Input suffix={currencySymbol} placeholder={t("depositPlaceholder")} />}
      </form.AppField>
      <p className="text-muted-foreground text-body-m">{t("depositHelp")}</p>
    </div>
  );
};
