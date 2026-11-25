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
    <div className="flex flex-col gap-2">
      {/* The field's id is its name: the label points at it. */}
      <Label htmlFor="deposit">
        {t("deposit")}{" "}
        <span className="text-muted-foreground text-xs font-normal">({tCommon("optional")})</span>
      </Label>
      <div className="w-36">
        <form.AppField name="deposit">
          {(field) => <field.Input suffix={currencySymbol} placeholder={t("depositPlaceholder")} />}
        </form.AppField>
      </div>
      <p className="text-muted-foreground text-sm">{t("depositHelp")}</p>
    </div>
  );
};
