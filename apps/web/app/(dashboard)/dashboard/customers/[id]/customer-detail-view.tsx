"use client";

import { useTranslations } from "next-intl";

import type { CustomerFieldValues } from "@louez/types";
import { type CustomerFormLayoutItem, resolveStoreCustomerFormLayout } from "@louez/validations";

import { DashboardBreadcrumbLabel } from "@/components/dashboard/dashboard-breadcrumbs-context";
import { useFormatLocale } from "@/hooks/use-format-locale";

import type {
  CustomerDetail,
  CustomerHistoryReservation,
  CustomerStats,
} from "./customer-detail.types";
import { CustomerDetailHeader } from "./customer-detail-header";
import { CustomerNotes } from "./customer-notes";
import { CustomerRecordEditor } from "./customer-record-editor";
import { CustomerRecordSide } from "./customer-record-side";
import type { CustomerRecord } from "./customer-record.types";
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
 * The customer's record: the figures across the top, then the record as its
 * own form (a customer is opened to fill in or correct them) with the
 * history beside it, under it on a phone.
 * Flat sections, no cards, as on the reservation page.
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
  const record: CustomerRecord = {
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
  };
  // The history, under the notes in the side column.
  const history = (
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
  );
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
      />

      {/* The figures across the page; under them, the record as its own form
          (read only in the landing demos) and, beside it, the notes then the
          history. */}
      <div className="@container/detail flex flex-col gap-xxl">
        <CustomerSummaryCard
          stats={stats}
          lastRentalStart={getLastRentalStart(reservations)}
          currency={currency}
        />
        {readOnly ? (
          <div className="flex flex-col gap-xxl @min-[64rem]/detail:grid @min-[64rem]/detail:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] @min-[64rem]/detail:items-start @min-[64rem]/detail:gap-x-[calc(var(--space-xxl)*4/3)]">
            <CustomerRecordSide
              customer={record}
              items={items}
              customFields={customFields}
              storeCountry={storeCountry}
              locale={formatLocale}
            />
            <div className="flex min-w-0 flex-col gap-xxl">
              <CustomerNotes notes={customer.notes || ""} />
              {history}
            </div>
          </div>
        ) : (
          <CustomerRecordEditor
            customer={record}
            items={items}
            customFields={customFields}
            aside={history}
          />
        )}
      </div>
    </div>
  );
};
