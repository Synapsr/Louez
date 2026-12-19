"use client";

import { useStore } from "@tanstack/react-form";
import { useTranslations } from "next-intl";

import { Checkbox } from "@louez/ui";
import { Field, FieldControl, FieldLabel } from "@louez/ui/components/field";

import type { CustomerFormApi } from "./use-customer-form";

interface CustomerFormCompanyToggleProps {
  form: CustomerFormApi;
}

/**
 * « Ajouter une entreprise », where the layout puts the company: the owner's
 * explicit choice of the customer type, as prod's Particulier / Entreprise
 * switch. Ticked, the customer is a business and the company's fields show
 * at their places (its name then required); unticked, a person, and the
 * company is cleared. A person with a company name on file stays a person
 * until it is ticked.
 */
export const CustomerFormCompanyToggle = ({ form }: CustomerFormCompanyToggleProps) => {
  const t = useTranslations("dashboard.customers.form");
  const isBusiness = useStore(form.store, (state) => state.values.customerType === "business");

  const handleCheckedChange = (checked: boolean) => {
    form.setFieldValue("customerType", checked ? "business" : "individual");
    if (checked) return;
    form.setFieldValue("companyName", "");
    form.setFieldValue("companyNumber", "");
    form.setFieldValue("vatNumber", "");
  };

  return (
    <Field id="customer-has-company" className="flex-row items-center">
      <FieldControl
        render={
          <Checkbox
            checked={isBusiness}
            onCheckedChange={(checked) => handleCheckedChange(checked === true)}
          />
        }
      />
      <FieldLabel className="cursor-pointer text-body-m font-regular">{t("addCompany")}</FieldLabel>
    </Field>
  );
};
