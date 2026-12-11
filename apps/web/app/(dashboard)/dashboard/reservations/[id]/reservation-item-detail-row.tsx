"use client";

import { useTranslations } from "next-intl";

import type { CustomerFieldDefinition } from "@louez/types";
import { Badge } from "@louez/ui";

import { CustomerFieldValue } from "@/components/dashboard/customers/customer-field-value";

import type { ItemDetailRow } from "./util.reservation-item-details";

interface ReservationItemDetailRowProps {
  row: ItemDetailRow<CustomerFieldDefinition>;
}

/** One rented unit, read at a glance while preparing the equipment: "VTT · 1/2 · Léa". */
export const ReservationItemDetailRow = ({ row }: ReservationItemDetailRowProps) => {
  const t = useTranslations("dashboard.reservationDetails.itemDetails");

  return (
    <li className="py-l first:pt-zero last:pb-zero">
      {/* Wraps rather than squeezing the name: the badge drops under it on a phone. */}
      <div className="flex flex-wrap items-center justify-between gap-x-l gap-y-xs">
        <p className="min-w-0 text-body-m">
          <span className="font-medium">{row.productName}</span>
          {row.position && <span className="text-muted-foreground"> · {row.position}</span>}
          {row.participantName && <span className="font-medium"> · {row.participantName}</span>}
        </p>
        {row.isIncomplete && <Badge variant="warning">{t("incomplete")}</Badge>}
      </div>
      {row.entries.length > 0 ? (
        <dl className="mt-s flex flex-wrap gap-x-xxl gap-y-xs text-body-m">
          {row.entries.map(({ field, value }) => (
            <div key={field.id} className="flex min-w-0 items-center gap-s">
              <dt className="text-muted-foreground shrink-0">{field.label}</dt>
              <dd className="min-w-0">
                {value === null ? (
                  <span className="text-warning-ink">
                    <span aria-hidden="true">—</span>
                    <span className="sr-only">{t("incomplete")}</span>
                  </span>
                ) : (
                  <CustomerFieldValue definition={field} value={value} />
                )}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="text-muted-foreground mt-xs text-body-m">{t("empty")}</p>
      )}
    </li>
  );
};
