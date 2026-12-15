"use client";

import { useTranslations } from "next-intl";

import type { PreparationSheetOutput } from "@louez/api/contracts/reservation-preparation-sheet";

interface PreparationSheetCustomerProps {
  customer: NonNullable<PreparationSheetOutput["customer"]>;
}

/** Who the goods are for and how to reach them: the last cell of the sheet's top strip. */
export const PreparationSheetCustomer = ({ customer }: PreparationSheetCustomerProps) => {
  const t = useTranslations("dashboard.reservations.preparationSheet");
  return (
    <div className="min-w-0 p-l break-inside-avoid">
      <h2 className="text-body-s font-medium text-muted-foreground">{t("customer")}</h2>
      <p className="mt-xs font-medium break-words">
        {customer.firstName} {customer.lastName}
        {customer.companyName ? (
          <span className="font-regular text-muted-foreground"> · {customer.companyName}</span>
        ) : null}
      </p>
      {[customer.phone, customer.email].filter(Boolean).map((line) => (
        <p key={line} className="mt-xxs text-body-s break-words">
          {line}
        </p>
      ))}
    </div>
  );
};
