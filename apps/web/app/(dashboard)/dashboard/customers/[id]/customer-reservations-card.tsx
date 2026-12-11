"use client";

import { useState } from "react";

import { CalendarDays, ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";

import { DashboardEmptyState } from "@/components/dashboard/shared/dashboard-empty-state";
import { DashboardSectionCard } from "@/components/dashboard/shared/dashboard-section-card";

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
    <div data-demo-target="customer-history">
      <DashboardSectionCard
        title={t("reservationHistory")}
        contentClassName="p-0 sm:p-0 pb-2 sm:pb-2"
      >
        {reservations.length === 0 ? (
          <DashboardEmptyState icon={CalendarDays} description={t("noReservationsForCustomer")} />
        ) : (
          <div className="space-y-l">
            {groups.map((group) => (
              <section key={group.key} aria-label={group.label}>
                <h3 className="text-muted-foreground px-xl pb-xs text-body-s font-medium uppercase sm:px-xxl">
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
              <div className="px-xl sm:px-xxl">
                <Button
                  variant="ghost"
                  touch
                  className="text-muted-foreground w-full"
                  onClick={() => setShowAllPast(true)}
                >
                  <ChevronDown className="size-4" />
                  {t("detail.showAllPast", { count: past.length })}
                </Button>
              </div>
            )}
          </div>
        )}
      </DashboardSectionCard>
    </div>
  );
};
