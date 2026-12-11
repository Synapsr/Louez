"use client";

import { Building2, User } from "lucide-react";
import { useTranslations } from "next-intl";

import { Label } from "@louez/ui";
import { SegmentedControl, SegmentedControlItem } from "@louez/ui/components/segmented-control";

import type { CustomerFormApi } from "./use-customer-form";

interface CustomerFormTypeSwitchProps {
  form: CustomerFormApi;
}

/** "Particulier | Entreprise": on top of the form, it decides which fields follow. */
export const CustomerFormTypeSwitch = ({ form }: CustomerFormTypeSwitchProps) => {
  const t = useTranslations("dashboard.customers");

  return (
    <form.Field name="customerType">
      {(field) => (
        <div className="space-y-m sm:max-w-sm">
          <Label>{t("form.customerKind")}</Label>
          <SegmentedControl
            fullWidth
            aria-label={t("form.customerKind")}
            value={field.state.value}
            onValueChange={(next) => field.handleChange(next)}
          >
            <SegmentedControlItem value="individual">
              <User aria-hidden />
              {t("customerType.individual")}
            </SegmentedControlItem>
            <SegmentedControlItem value="business">
              <Building2 aria-hidden />
              {t("customerType.business")}
            </SegmentedControlItem>
          </SegmentedControl>
        </div>
      )}
    </form.Field>
  );
};
