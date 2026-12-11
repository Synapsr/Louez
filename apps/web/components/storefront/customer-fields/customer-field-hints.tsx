"use client";

import { TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";

import { FieldError } from "@louez/ui/components/field";

import { type CustomerFieldHintField, getCustomerFieldHintKind } from "./util.customer-field-hint";

interface CustomerFieldHintsProps {
  /** Referenced by the control's `aria-describedby`. */
  id: string;
  field: CustomerFieldHintField;
  value: string;
  error?: string;
}

export const CustomerFieldHints = ({ id, field, value, error }: CustomerFieldHintsProps) => {
  const t = useTranslations("storefront.customerFields");

  switch (getCustomerFieldHintKind(field, value, error)) {
    case "error":
      return <FieldError id={id}>{error}</FieldError>;
    case "warning":
      return (
        <p id={id} className="flex items-start gap-s text-body-m">
          <TriangleAlert aria-hidden className="mt-xxs size-4 shrink-0 text-warning" />
          {t("suspicious")}
        </p>
      );
    case "help":
      return (
        <p id={id} className="text-body-m text-muted-foreground">
          {field.helpText}
        </p>
      );
    default:
      return null;
  }
};
