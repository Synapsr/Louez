import { DateChangeReview } from "@/components/reservations/date-change-review";
import { getDateChangeRequests } from "@louez/validations";
import { formatStoreDate } from "@/lib/utils/store-date";
import { getRequestFormatLocale } from "@/lib/i18n/format-locale.server";
import { hasPermission } from "@/lib/store-context";
import {
  customers,
  db,
  inspections,
  inspectionItems,
  inspectionPhotos,
  documents,
  invoicePayments,
  invoices,
  payments,
  reservations,
  reservationActivity,
  storeLegalProfiles,
} from "@louez/db";
import { ORPCError } from "@orpc/server";
import { and, desc, eq, gt, inArray, isNull, ne, notInArray } from "drizzle-orm";
import { redirect, notFound } from "next/navigation";

import { listReservationItemDetails } from "@louez/api/services/customer-fields-online";
import { DEFAULT_INSPECTION_SETTINGS, withCustomerNotificationDefaults } from "@louez/types";

import { DashboardBreadcrumbLabel } from "@/components/dashboard/dashboard-breadcrumbs-context";
import { TestReservationGuide } from "@/components/dashboard/test-reservation/test-reservation-guide";

import { getDashboardKind, type StripeDashboardKind } from "@louez/api/adapters/stripe-connect";
import { logProviderError } from "@louez/api/platform/sanitize-error";

import { apiPorts } from "@/lib/api/ports";
import { serverApi } from "@/lib/api/server-api";
import { getStripeAccountAccess } from "@/lib/stripe/account-migration";

import { isSmsConfigured } from "@/lib/sms";
import { getCurrentStore } from "@/lib/store-context";

import { ReservationDetailClient } from "./reservation-detail-client";
import { opensInStripe } from "./util.stripe-refund";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

interface ReservationDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function ReservationDetailPage({ params }: ReservationDetailPageProps) {
  const store = await getCurrentStore();

  if (!store) {
    redirect("/onboarding");
  }

  const { id } = await params;

  const reservation = await (await serverApi()).reservations.get({ id }).catch((error: unknown) => {
    // Another store's id, or one that is not an id at all.
    if (error instanceof ORPCError && (error.status === 404 || error.code === "BAD_REQUEST")) {
      return null;
    }
    throw error;
  });
  if (!reservation) notFound();

  // The reservation's own currency, frozen when it was made; the store's for an older one.
  const currency = reservation.currency;
  const storeTimezone = store.settings?.timezone;
  const smsConfigured = isSmsConfigured();
  // The partial return dialog offers the customer's receipt only when the store sends it.
  const partialReturnEmail = withCustomerNotificationDefaults(
    store.customerNotificationSettings,
  ).customer_partial_return;
  const stripeConfigured = Boolean(store.stripeAccountId);
  // The dashboard Stripe gives each account a payment row can open on (the one it was
  // taken on, else the store's), read once per account for the page: its link says where
  // it leads, and a payment on an account the store left says so. An account other stores
  // the member does not manage share, the store's active one or one it left, is not
  // opened from here, nor read: its dashboard shows the whole account
  // (`getStripeAccountAccess`).
  const stripeClient = apiPorts.stripeConnect?.() ?? null;
  const rowAccountIds = [
    ...new Set(
      reservation.payments
        .filter(opensInStripe)
        .map((payment) => payment.stripeAccountId ?? store.stripeAccountId)
        .filter((accountId) => accountId !== null),
    ),
  ];
  const sharedAccountIds = (
    await Promise.all(
      rowAccountIds.map(async (accountId) =>
        (await getStripeAccountAccess(store.id, accountId)) === "full" ? null : accountId,
      ),
    )
  ).filter((accountId) => accountId !== null);
  const paymentAccountIds = rowAccountIds.filter(
    (accountId) => !sharedAccountIds.includes(accountId),
  );
  const readDashboardKind = async (accountId: string): Promise<StripeDashboardKind | null> => {
    if (!stripeClient) return null;
    return getDashboardKind(stripeClient, accountId).catch((error: unknown) => {
      logProviderError("Stripe account read failed", error);
      return null;
    });
  };
  const dashboardKindByAccount: Record<string, StripeDashboardKind | null> = Object.fromEntries(
    await Promise.all(
      paymentAccountIds.map(
        async (accountId) => [accountId, await readDashboardKind(accountId)] as const,
      ),
    ),
  );
  const inspectionSettings = store.settings?.inspection || DEFAULT_INSPECTION_SETTINGS;

  // Default the payment method select to the store's last manually recorded method
  const [lastManualPayment] = await db
    .select({ method: payments.method })
    .from(payments)
    .innerJoin(reservations, eq(reservations.id, payments.reservationId))
    .where(
      and(
        eq(reservations.storeId, store.id),
        eq(payments.status, "completed"),
        ne(payments.method, "stripe"),
      ),
    )
    .orderBy(desc(payments.createdAt))
    .limit(1);

  const defaultPaymentMethod =
    lastManualPayment && lastManualPayment.method !== "stripe" ? lastManualPayment.method : "cash";

  const reservationInspections = await db
    .select({
      id: inspections.id,
      type: inspections.type,
      status: inspections.status,
      hasDamage: inspections.hasDamage,
      createdAt: inspections.createdAt,
      signedAt: inspections.signedAt,
    })
    .from(inspections)
    .where(eq(inspections.reservationId, id));

  const departureInspection = reservationInspections.find((i) => i.type === "departure");
  const returnInspection = reservationInspections.find((i) => i.type === "return");

  const getInspectionData = async (inspectionId: string | undefined) => {
    if (!inspectionId) return null;

    const items = await db
      .select({ id: inspectionItems.id })
      .from(inspectionItems)
      .where(eq(inspectionItems.inspectionId, inspectionId));

    const photos = await db
      .select({ id: inspectionPhotos.id })
      .from(inspectionPhotos)
      .innerJoin(inspectionItems, eq(inspectionItems.id, inspectionPhotos.inspectionItemId))
      .where(eq(inspectionItems.inspectionId, inspectionId));

    return { itemCount: items.length, photoCount: photos.length };
  };

  const departureData = departureInspection
    ? await getInspectionData(departureInspection.id)
    : null;
  const returnData = returnInspection ? await getInspectionData(returnInspection.id) : null;

  const linkedPaymentIds = db
    .select({ paymentId: invoicePayments.paymentId })
    .from(invoicePayments);
  const [reservationInvoices, legalProfile, uninvoicedPayment, itemDetails] = await Promise.all([
    db
      .select({
        id: invoices.id,
        number: invoices.number,
        type: invoices.type,
        issueDate: invoices.issueDate,
        totalInclTax: invoices.totalInclTax,
        currency: invoices.currency,
        transmissionStatus: invoices.transmissionStatus,
      })
      .from(invoices)
      .innerJoin(documents, eq(documents.id, invoices.documentId))
      .where(and(eq(invoices.reservationId, id), eq(invoices.storeId, store.id)))
      .orderBy(desc(invoices.issueDate), desc(invoices.createdAt)),
    db
      .select({ invoicingEnabled: storeLegalProfiles.invoicingEnabled })
      .from(storeLegalProfiles)
      .where(eq(storeLegalProfiles.storeId, store.id))
      .limit(1)
      .then(([profile]) => profile ?? null),
    db
      .select({ id: payments.id })
      .from(payments)
      .where(
        and(
          eq(payments.reservationId, id),
          eq(payments.status, "completed"),
          isNull(payments.stripeRefundId),
          isNull(payments.refundOfPaymentId),
          inArray(payments.type, ["rental", "damage", "adjustment", "deposit_capture"]),
          gt(payments.amount, "0"),
          notInArray(payments.id, linkedPaymentIds),
        ),
      )
      .limit(1)
      .then(([payment]) => payment ?? null),
    listReservationItemDetails({ storeId: store.id, reservationId: id, audience: "team" }),
  ]);

  // The customer's own note, shown in the customer card: only when the
  // reservation shows its customer to this caller.
  const customerNote = reservation.customer
    ? await db
        .select({ notes: customers.notes })
        .from(customers)
        .where(and(eq(customers.id, reservation.customer.id), eq(customers.storeId, store.id)))
        .limit(1)
        .then(([customer]) => customer?.notes ?? null)
    : null;

  const formattedDepartureInspection =
    departureInspection && departureData
      ? {
          id: departureInspection.id,
          type: departureInspection.type as "departure" | "return",
          status: departureInspection.status as "draft" | "completed" | "signed",
          hasDamage: departureInspection.hasDamage,
          itemCount: departureData.itemCount,
          photoCount: departureData.photoCount,
          createdAt: departureInspection.createdAt,
          signedAt: departureInspection.signedAt,
        }
      : null;

  const formattedReturnInspection =
    returnInspection && returnData
      ? {
          id: returnInspection.id,
          type: returnInspection.type as "departure" | "return",
          status: returnInspection.status as "draft" | "completed" | "signed",
          hasDamage: returnInspection.hasDamage,
          itemCount: returnData.itemCount,
          photoCount: returnData.photoCount,
          createdAt: returnInspection.createdAt,
          signedAt: returnInspection.signedAt,
        }
      : null;

  const requestRows = await db
    .select({ id: reservationActivity.id, metadata: reservationActivity.metadata })
    .from(reservationActivity)
    .where(eq(reservationActivity.reservationId, id))
    .orderBy(desc(reservationActivity.createdAt));
  const dateRequest = getDateChangeRequests(requestRows).find(
    (request) => request.status === "pending",
  );
  const { intl: formatLocale } = await getRequestFormatLocale();
  const testReservation = await (await serverApi()).testReservations.get({});

  return (
    <>
      <DashboardBreadcrumbLabel label={`#${reservation.number}`} />
      {dateRequest ? (
        <DateChangeReview
          reservationId={id}
          request={dateRequest}
          dateLabel={formatStoreDate(
            dateRequest.requestedEndDate,
            storeTimezone,
            "DATE_AT_TIME",
            formatLocale,
          )}
          canWrite={hasPermission(store.role, "write")}
        />
      ) : null}
      {testReservation.reservation?.id === id ? (
        <TestReservationGuide
          reservationId={id}
          initialStatus={reservation.status}
          initialState={testReservation}
          className="mb-xxl"
        />
      ) : null}
      <ReservationDetailClient
        reservationId={id}
        initialReservation={reservation}
        storeId={store.id}
        storeSlug={store.slug}
        currency={currency}
        storeTimezone={storeTimezone}
        smsConfigured={smsConfigured}
        stripeConfigured={stripeConfigured}
        defaultPaymentMethod={defaultPaymentMethod}
        inspectionSettings={inspectionSettings}
        contractSignatureMode={store.settings?.contractSignatureMode}
        preparationEnabled={store.settings?.reservationPreparationEnabled === true}
        showStoreLocations={Boolean(store.settings?.delivery?.multiLocationEnabled)}
        departureInspection={formattedDepartureInspection}
        returnInspection={formattedReturnInspection}
        invoices={reservationInvoices}
        canGenerateInvoice={Boolean(legalProfile?.invoicingEnabled && uninvoicedPayment)}
        stripeAccess={{
          canRefund: hasPermission(store.role, "write"),
          canOpenStripe: hasPermission(store.role, "manage_settings"),
          activeStripeAccountId: store.stripeAccountId,
          dashboardKindByAccount,
          sharedAccountIds,
        }}
        initialItemDetails={itemDetails}
        customerNote={customerNote}
        canWrite={hasPermission(store.role, "write")}
        partialReturnEmailEnabled={partialReturnEmail.enabled && partialReturnEmail.email}
        // A unit goes into maintenance by the units' own right, and never from
        // a test reservation: its rehearsal holds no stock.
        partialReturnMaintenanceAllowed={
          hasPermission(store.role, "write") && testReservation.reservation?.id !== id
        }
      />
    </>
  );
}
