"use client";

import { CircleCheck } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";

interface CheckoutSavedFieldsSummaryProps {
  fields: { id: string; label: string }[];
  onEdit: () => void;
}

/**
 * "Informations déjà renseignées · Modifier". The labels say what is on file
 * without echoing the values (an ID number has no business on screen here).
 */
export const CheckoutSavedFieldsSummary = ({ fields, onEdit }: CheckoutSavedFieldsSummaryProps) => {
  const t = useTranslations("storefront.checkout");

  return (
    <div className="flex items-center justify-between gap-l corner-m bg-muted px-l py-m text-body-m">
      <div className="flex min-w-0 items-start gap-m">
        <CircleCheck aria-hidden className="mt-xxs size-4 shrink-0 text-success" />
        <div className="min-w-0">
          <p>{t("customFields.savedSummary")}</p>
          <p className="truncate text-body-s text-muted-foreground">
            {fields.map((field) => field.label).join(", ")}
          </p>
        </div>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="shrink-0 text-muted-foreground"
        onClick={onEdit}
      >
        {t("modify")}
      </Button>
    </div>
  );
};
