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
    <section className="border-b py-5 break-inside-avoid">
      <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {t("customer")}
      </h2>
      <p className="mt-1 text-base font-semibold">
        {customer.firstName} {customer.lastName}
        {customer.companyName ? (
          <span className="font-normal text-muted-foreground"> · {customer.companyName}</span>
        ) : null}
      </p>
      {contact ? <p className="mt-0.5 text-sm">{contact}</p> : null}
      {fields.length > 0 ? (
        <dl className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 print:grid-cols-2">
          {fields.map((field) => (
            <PreparationSheetFieldValue key={field.id} field={field} />
          ))}
        </dl>
      ) : null}
    </section>
  );
};
