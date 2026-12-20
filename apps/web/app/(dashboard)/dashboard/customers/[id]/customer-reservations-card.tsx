"use client";

import { useState } from "react";

import Link from "next/link";

import { ChevronDown, Plus } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";

import { HomeEmptyState } from "@/components/dashboard/home/home-empty-state";

import { ReadingSection } from "../../reservations/[id]/reservation-reading-sections";

import type { CustomerDetail, CustomerHistoryReservation } from "./customer-detail.types";
import { CustomerReservationRow } from "./customer-reservation-row";
import { splitCustomerHistory } from "./util.customer-stats";

interface CustomerReservationsCardProps {
  reservations: CustomerHistoryReservation[];
  customer: CustomerDetail;
  currency: string;
  timezone: string | null | undefined;
  formatLocale: string;
  readOnly?: boolean;
  onOpenReservation?: (reservation: CustomerHistoryReservation) => void;
  getReservationHref?: (reservation: CustomerHistoryReservation) => string;
}

/** Past reservations shown before "Voir les N réservations". */
const PAST_PREVIEW = 5;

/** The history: what is to come or out first, then what is over. */
export const CustomerReservationsCard = ({
  reservations,
  customer,
  currency,
  timezone,
  formatLocale,
  readOnly = false,
  onOpenReservation,
  getReservationHref,
}: CustomerReservationsCardProps) => {
  const t = useTranslations("dashboard.customers");
  const [showAllPast, setShowAllPast] = useState(false);

  const { upcoming, past } = splitCustomerHistory(reservations);
  const shownPast = showAllPast ? past : past.slice(0, PAST_PREVIEW);
  const groups = [
    { key: "upcoming", label: t("detail.upcoming"), rows: upcoming },
    { key: "past", label: t("detail.past"), rows: shownPast },
  ].filter((group) => group.rows.length > 0);

  return (
    <ReadingSection title={t("reservationHistory")}>
      <div data-demo-target="customer-history">
        {reservations.length === 0 ? (
          // Nothing booked yet: the design system's empty state (the drawing
          // of a list, a title, a sentence) and the one way forward.
          <HomeEmptyState
            illustration="list"
            title={t("noReservationsForCustomer")}
            description={t("detail.noReservationsDescription")}
            action={
              readOnly ? undefined : (
                <Button
                  variant="outline"
                  render={<Link href={`/dashboard/reservations/new?customerId=${customer.id}`} />}
                >
                  <Plus data-slot="icon" />
                  {t("detail.newReservation")}
                </Button>
              )
            }
          />
        ) : (
          <div className="space-y-l">
            {groups.map((group) => (
              <section key={group.key} aria-label={group.label}>
                <h3 className="text-muted-foreground pb-xs text-body-s font-medium">
                  {group.label}
                </h3>
                <ul className="divide-y">
                  {group.rows.map((reservation) => (
                    <CustomerReservationRow
                      key={reservation.id}
                      reservation={reservation}
                      customer={customer}
                      currency={currency}
                      timezone={timezone}
                      formatLocale={formatLocale}
                      readOnly={readOnly}
                      onOpenReservation={onOpenReservation}
                      getReservationHref={getReservationHref}
                    />
                  ))}
                </ul>
              </section>
            ))}
            {past.length > PAST_PREVIEW && !showAllPast && (
              <Button
                // Inside the record's form: never a submit.
                type="button"
                variant="ghost"
                touch
                className="text-muted-foreground w-full"
                onClick={() => setShowAllPast(true)}
              >
                <ChevronDown className="size-4" />
                {t("detail.showAllPast", { count: past.length })}
              </Button>
            )}
          </div>
        )}
      </div>
    </ReadingSection>
  );
};
