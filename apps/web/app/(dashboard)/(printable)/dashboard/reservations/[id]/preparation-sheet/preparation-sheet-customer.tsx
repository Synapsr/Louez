"use client";

import { useTranslations } from "next-intl";

import type {
  PreparationFieldValue,
  PreparationSheetOutput,
} from "@louez/api/contracts/reservation-preparation-sheet";

import { PreparationSheetFieldValue } from "./preparation-sheet-field-value";

interface PreparationSheetCustomerProps {
  customer: NonNullable<PreparationSheetOutput["customer"]>;
  fields: PreparationFieldValue[];
}

/** Who the goods are for, how to reach them, and the custom fields the store keeps on them. */
export const PreparationSheetCustomer = ({ customer, fields }: PreparationSheetCustomerProps) => {
  const t = useTranslations("dashboard.reservations.preparationSheet");
  const contact = [customer.phone, customer.email].filter(Boolean).join(" · ");

  return (
    <section className="edge-b-s py-xl break-inside-avoid">
      <h2 className="text-body-s font-medium text-muted-foreground">
        {t("customer")}
      </h2>
      <p className="mt-xs text-body-l font-medium">
        {customer.firstName} {customer.lastName}
        {customer.companyName ? (
          <span className="font-normal text-muted-foreground"> · {customer.companyName}</span>
        ) : null}
      </p>
      {contact ? <p className="mt-xxs text-body-m">{contact}</p> : null}
      {fields.length > 0 ? (
        <dl className="mt-l grid gap-x-xxl gap-y-xs text-body-m sm:grid-cols-2 print:grid-cols-2">
          {fields.map((field) => (
            <PreparationSheetFieldValue key={field.id} field={field} />
          ))}
        </dl>
      ) : null}
    </section>
  );
};
