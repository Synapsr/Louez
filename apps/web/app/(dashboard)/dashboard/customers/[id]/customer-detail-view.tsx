"use client";

import { useState } from "react";

import { useSearchParams } from "next/navigation";

import { useTranslations } from "next-intl";

import type { CustomerFieldValues } from "@louez/types";
import { type CustomerFormLayoutItem, resolveStoreCustomerFormLayout } from "@louez/validations";

import { DashboardBreadcrumbLabel } from "@/components/dashboard/dashboard-breadcrumbs-context";
import { DashboardSectionCard } from "@/components/dashboard/shared/dashboard-section-card";
import { useFormatLocale } from "@/hooks/use-format-locale";

import type {
  CustomerDetail,
  CustomerHistoryReservation,
  CustomerStats,
} from "./customer-detail.types";
import { CustomerDetailHeader } from "./customer-detail-header";
import { CustomerNotes } from "./customer-notes";
import { CustomerRecordSide } from "./customer-record-side";
import { CustomerReservationsCard } from "./customer-reservations-card";
import { CustomerSummaryCard } from "./customer-summary-card";
import { getLastRentalStart } from "./util.customer-stats";

interface CustomerDetailViewProps {
  customer: CustomerDetail;
  reservations: CustomerHistoryReservation[];
  stats: CustomerStats;
  /** Store data the record reads; the landing demos keep the defaults. */
  currency?: string;
  timezone?: string | null;
  storeCountry?: string;
  /** The customer form's layout, hidden items left out, both customer types. */
  items?: CustomerFormLayoutItem[];
  customFields?: CustomerFieldValues;
  readOnly?: boolean;
  onBack?: () => void;
  onOpenReservation?: (reservation: CustomerHistoryReservation) => void;
  getReservationHref?: (reservation: CustomerHistoryReservation) => string;
}

/** A record shown without store settings (landing demos): the default layout, no custom field. */
const DEFAULT_ITEMS = resolveStoreCustomerFormLayout({
  settings: null,
  scope: "customer",
  definitions: [],
});

/**
 * The customer's record, read on the phone: who it is, then the notes and
 * what is to come or owed, the record and the figures last. Desktop: notes
 * and history on the left; the summary over the record on the right.
 */
export const CustomerDetailView = ({
  customer,
  reservations,
  stats,
  currency = "EUR",
  timezone = null,
  storeCountry = "FR",
  items = DEFAULT_ITEMS,
  customFields = {},
  readOnly = false,
  onBack,
  onOpenReservation,
  getReservationHref,
}: CustomerDetailViewProps) => {
  const t = useTranslations("dashboard.customers");
  const { intl: formatLocale } = useFormatLocale();
  const searchParams = useSearchParams();
  // "Modifier", the record's pencil and "Compléter N champs" open the same Sheet;
  // `/edit` redirects here with `?edit=1`.
  const [editOpen, setEditOpen] = useState(searchParams.get("edit") === "1");

  const isBusiness = customer.customerType === "business" && Boolean(customer.companyName);
  const fullName = `${customer.firstName} ${customer.lastName}`.trim();
  const displayName = isBusiness ? (customer.companyName ?? fullName) : fullName;

  return (
    <div className="space-y-xl sm:space-y-xxl">
      <DashboardBreadcrumbLabel label={displayName} />

      <CustomerDetailHeader
        customer={customer}
        displayName={displayName}
        contactName={isBusiness ? fullName : null}
        reservationCount={reservations.length}
        timezone={timezone}
        formatLocale={formatLocale}
        readOnly={readOnly}
        onBack={onBack}
        onEdit={() => setEditOpen(true)}
      />

      <div className="grid items-start gap-xl sm:gap-xxl lg:grid-cols-3">
        <div className="min-w-0 space-y-xl sm:space-y-xxl lg:col-span-2">
          <DashboardSectionCard title={t("notes.title")}>
            <CustomerNotes
              customerId={customer.id}
              initialNotes={customer.notes || ""}
              readOnly={readOnly}
            />
          </DashboardSectionCard>
          <CustomerReservationsCard
            reservations={reservations}
            customer={customer}
            currency={currency}
            timezone={timezone}
            formatLocale={formatLocale}
            readOnly={readOnly}
            onOpenReservation={onOpenReservation}
            getReservationHref={getReservationHref}
          />
        </div>

        {/* Phone: the column dissolves into the page, the summary after the record. */}
        <div className="contents lg:block lg:min-w-0 lg:space-y-xxl">
          {reservations.length > 0 && (
            <CustomerSummaryCard
              stats={stats}
              lastRentalStart={getLastRentalStart(reservations)}
              currency={currency}
              className="order-last lg:order-none"
            />
          )}
          <CustomerRecordSide
            customer={{
              id: customer.id,
              customerType: customer.customerType,
              email: customer.email,
              firstName: customer.firstName,
              lastName: customer.lastName,
              companyName: customer.companyName,
              companyNumber: customer.companyNumber,
              vatNumber: customer.vatNumber,
              phone: customer.phone,
              address: customer.address,
              city: customer.city,
              postalCode: customer.postalCode,
              country: customer.country,
              birthDate: customer.birthDate ?? null,
              acquisitionSource: customer.acquisitionSource ?? null,
              acquisitionSourceDetail: customer.acquisitionSourceDetail ?? null,
              socialLinks: customer.socialLinks ?? null,
              notes: customer.notes,
              createdVia: customer.createdVia ?? null,
            }}
            items={items}
            customFields={customFields}
            storeCountry={storeCountry}
            locale={formatLocale}
            editOpen={editOpen}
            onEditOpenChange={setEditOpen}
            readOnly={readOnly}
          />
        </div>
      </div>
    </div>
  );
};
