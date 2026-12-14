"use client";

import { useState } from "react";

import { useStore } from "@tanstack/react-form";
import { useTranslations } from "next-intl";

import { Checkbox } from "@louez/ui";
import { Field, FieldControl, FieldLabel } from "@louez/ui/components/field";
import type { CustomerFieldIssueCode, CustomerFormLayoutItem } from "@louez/validations";

import { CustomerFormFields } from "./customer-form-fields";
import type { CustomerFormApi } from "./use-customer-form";
import { hasCustomerCompanyValues } from "./util.customer-form";

interface CustomerFormCompanyProps {
  form: CustomerFormApi;
  /** The company's fields the form shows, in the owner's layout order. */
  items: readonly CustomerFormLayoutItem[];
  fieldIssues: Record<string, CustomerFieldIssueCode>;
  customerId?: string;
}

/**
 * A customer is a person who may also give a company, as on the online store:
 * « Ajouter une entreprise » unfolds its name, number and VAT number, all
 * optional. Open from the start when the customer already has one; unticked,
 * the company is cleared. Each reservation then bills the company or the person.
 */
export const CustomerFormCompany = ({
  form,
  items,
  fieldIssues,
  customerId,
}: CustomerFormCompanyProps) => {
  const t = useTranslations("dashboard.customers.form");
  const hasCompany = useStore(form.store, (state) => hasCustomerCompanyValues(state.values));
  // Ticking only unfolds the fields: nothing changes until one is filled.
  const [isOpen, setIsOpen] = useState(hasCompany);
  const isChecked = isOpen || hasCompany;

  if (items.length === 0) return null;

  const handleCheckedChange = (checked: boolean) => {
    setIsOpen(checked);
    if (checked) return;
    form.setFieldValue("companyName", "");
    form.setFieldValue("companyNumber", "");
    form.setFieldValue("vatNumber", "");
  };

  return (
    <div className="grid gap-xl">
      <Field id="customer-has-company" className="flex-row items-center">
        <FieldControl
          render={
            <Checkbox
              checked={isChecked}
              onCheckedChange={(checked) => handleCheckedChange(checked === true)}
            />
          }
        />
        <FieldLabel className="cursor-pointer text-body-m font-regular">
          {t("addCompany")}
        </FieldLabel>
      </Field>
      {isChecked && (
        <CustomerFormFields
          form={form}
          items={items}
          fieldIssues={fieldIssues}
          customerId={customerId}
        />
      )}
    </div>
  );
};
