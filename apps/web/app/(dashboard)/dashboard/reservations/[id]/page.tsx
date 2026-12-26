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
  storeLegalProfiles,
} from "@louez/db";
import { canTakeOnlinePayments, onlineDepositOf } from "@louez/payments/collector";
import { ORPCError } from "@orpc/server";
import { and, desc, eq, gt, inArray, isNull, notExists, notInArray, sql } from "drizzle-orm";
import { redirect, notFound } from "next/navigation";

import { getReservationInput, reservationOutput } from "@louez/api/contracts/reservations";
import { customerLinks, reservationLinks } from "@louez/api/platform/links";
import { depositReturnDeadlineOf } from "@louez/api/services/deposit-returns";
import { getReservation, type ReservationReader } from "@louez/api/services/reservations";
import { getTestReservationState } from "@louez/api/services/test-reservations";
import { DEFAULT_INSPECTION_SETTINGS, withCustomerNotificationDefaults } from "@louez/types";

import { DashboardBreadcrumbLabel } from "@/components/dashboard/dashboard-breadcrumbs-context";
import { TestReservationGuide } from "@/components/dashboard/test-reservation/test-reservation-guide";

import { getDashboardKind, type StripeDashboardKind } from "@louez/api/adapters/stripe-connect";
import { logProviderError } from "@louez/api/platform/sanitize-error";

import { apiPorts } from "@/lib/api/ports";
import { getStripeAccountAccess, signedInConnectViewer } from "@/lib/stripe/account-migration";

import { isSmsConfigured } from "@/lib/sms";
import { getCurrentStore } from "@/lib/store-context";
import { onlineDepositWay } from "@/lib/reservations/util.customer-deposit";

import { ReservationDetailClient, type StripeAccountsReading } from "./reservation-detail-client";
import { isManualPaymentMethod } from "./util.payment-refunds";
import { opensInStripe } from "./util.stripe-refund";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

interface ReservationDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function ReservationDetailPage({ params }: ReservationDetailPageProps) {
  const [store, { id }] = await Promise.all([getCurrentStore(), params]);

  if (!store) {
    redirect("/onboarding");
  }

  if (!getReservationInput.safeParse({ id }).success) {
    notFound();
  }

  const canRead = hasPermission(store.role, "read");
  const reader: ReservationReader = {
    storeId: store.id,
    currency: store.settings?.currency ?? "EUR",
    timezone: store.settings?.timezone ?? null,
    customers: canRead,
    payments: canRead,
    depositReturnDeadline: depositReturnDeadlineOf(store.settings),
    testReservations: true,
  };

  // Everything the page needs that only depends on `store` and `id`, loaded at
  // once: the dev database is remote, so waiting on one query before the next
  // multiplies round-trip latency. Item details (`itemDetails`) load on the
  // client through TanStack Query (`ItemsBlock`) rather than blocking SSR.
  const [
    rawReservation,
    lastManualPayment,
    reservationInspections,
    reservationInvoices,
    legalProfile,
    uninvoicedPayment,
    reservationMeta,
    { intl: formatLocale },
  ] = await Promise.all([
    getReservation(reader, id).catch((error: unknown) => {
      // Another store's id, or one that is not an id at all.
      if (error instanceof ORPCError && (error.status === 404 || error.code === "BAD_REQUEST")) {
        return null;
      }
      throw error;
    }),
    // Default the payment method select to the store's last manually recorded method
    db
      .select({ method: payments.method })
      .from(payments)
      .innerJoin(reservations, eq(reservations.id, payments.reservationId))
      .where(
        and(
          eq(reservations.storeId, store.id),
          eq(payments.status, "completed"),
          notInArray(payments.method, ["stripe", "online"]),
        ),
      )
      .orderBy(desc(payments.createdAt))
      .limit(1)
      .then(([row]) => row ?? null),
    // Inspections with their item and photo counts in a single grouped read.
    db
      .select({
        id: inspections.id,
        type: inspections.type,
        status: inspections.status,
        hasDamage: inspections.hasDamage,
        createdAt: inspections.createdAt,
        signedAt: inspections.signedAt,
        itemCount: sql<number>`COUNT(DISTINCT ${inspectionItems.id})`.mapWith(Number),
        photoCount: sql<number>`COUNT(DISTINCT ${inspectionPhotos.id})`.mapWith(Number),
      })
      .from(inspections)
      .leftJoin(inspectionItems, eq(inspectionItems.inspectionId, inspections.id))
      .leftJoin(inspectionPhotos, eq(inspectionPhotos.inspectionItemId, inspectionItems.id))
      .where(eq(inspections.reservationId, id))
      .groupBy(
        inspections.id,
        inspections.type,
        inspections.status,
        inspections.hasDamage,
        inspections.createdAt,
        inspections.signedAt,
      ),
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
          notExists(
            db
              .select({ id: invoicePayments.id })
              .from(invoicePayments)
              .where(eq(invoicePayments.paymentId, payments.id)),
          ),
        ),
      )
      .limit(1)
      .then(([payment]) => payment ?? null),
    // Customer's own note (only shown when the reservation shows its customer)
    // and whether this reservation is a test one (only those need the guide state).
    db
      .select({
        customerId: reservations.customerId,
        notes: customers.notes,
        isTest: reservations.isTest,
      })
      .from(reservations)
      .leftJoin(
        customers,
        and(eq(customers.id, reservations.customerId), eq(customers.storeId, store.id)),
      )
      .where(and(eq(reservations.id, id), eq(reservations.storeId, store.id)))
      .limit(1)
      .then(([row]) => row ?? null),
    getRequestFormatLocale(),
  ]);

  if (!rawReservation) notFound();

  const reservation = reservationOutput.parse({
    ...rawReservation,
    links: reservationLinks(apiPorts.urls, store, rawReservation),
    customer: rawReservation.customer
      ? {
          ...rawReservation.customer,
          links: customerLinks(apiPorts.urls, store, rawReservation.customer),
        }
      : null,
  });

  // Only read the test guide state when this reservation is actually a test one.
  const testReservation = reservationMeta?.isTest ? await getTestReservationState(store) : null;

  // The reservation's own currency, frozen when it was made; the store's for an older one.
  const currency = reservation.currency;
  const storeTimezone = store.settings?.timezone;
  const smsConfigured = isSmsConfigured();
  // The partial return dialog offers the customer's receipt only when the store sends it.
  const partialReturnEmail = withCustomerNotificationDefaults(
    store.customerNotificationSettings,
  ).customer_partial_return;
  // A saved card and refunds from here need Stripe Connect in use; a link, any processor.
  const stripeConfigured = Boolean(store.stripeAccountId) && !store.paymentProcessor;
  const onlinePayments = canTakeOnlinePayments(store);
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
  // Read in the background, never awaited here: the page renders at once and
  // the payments' Stripe links follow (`stripeAccounts`). Until then, and if
  // the read fails, every account counts as shared, so no row opens a
  // dashboard it should not.
  const readStripeAccounts = async (): Promise<StripeAccountsReading> => {
    if (rowAccountIds.length === 0) return { dashboardKindByAccount: {}, sharedAccountIds: [] };
    const stripeViewer = await signedInConnectViewer();
    const sharedAccountIds = (
      await Promise.all(
        rowAccountIds.map(async (accountId) =>
          (await getStripeAccountAccess(store.id, accountId, stripeViewer)) === "full"
            ? null
            : accountId,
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
    const dashboardKindByAccount = Object.fromEntries(
      await Promise.all(
        paymentAccountIds.map(
          async (accountId) => [accountId, await readDashboardKind(accountId)] as const,
        ),
      ),
    );
    return { dashboardKindByAccount, sharedAccountIds };
  };
  const stripeAccounts = readStripeAccounts().catch((error: unknown) => {
    logProviderError("Stripe account access read failed", error);
    return { dashboardKindByAccount: {}, sharedAccountIds: rowAccountIds };
  });

  const inspectionSettings = store.settings?.inspection || DEFAULT_INSPECTION_SETTINGS;
  const defaultPaymentMethod =
    lastManualPayment && isManualPaymentMethod(lastManualPayment.method)
      ? lastManualPayment.method
      : "cash";

  const departureInspection = reservationInspections.find((i) => i.type === "departure");
  const returnInspection = reservationInspections.find((i) => i.type === "return");
  // Read beside the reservation, not after it: only the note of the customer
  // the reservation shows, should it have changed between the two reads.
  const customerNote =
    reservation.customer && reservationMeta?.customerId === reservation.customer.id
      ? (reservationMeta.notes ?? null)
      : null;

  const formattedDepartureInspection = departureInspection
    ? {
        id: departureInspection.id,
        type: departureInspection.type as "departure" | "return",
        status: departureInspection.status as "draft" | "completed" | "signed",
        hasDamage: departureInspection.hasDamage,
        itemCount: departureInspection.itemCount,
        photoCount: departureInspection.photoCount,
        createdAt: departureInspection.createdAt,
        signedAt: departureInspection.signedAt,
      }
    : null;

  const formattedReturnInspection = returnInspection
    ? {
        id: returnInspection.id,
        type: returnInspection.type as "departure" | "return",
        status: returnInspection.status as "draft" | "completed" | "signed",
        hasDamage: returnInspection.hasDamage,
        itemCount: returnInspection.itemCount,
        photoCount: returnInspection.photoCount,
        createdAt: returnInspection.createdAt,
        signedAt: returnInspection.signedAt,
      }
    : null;

  const dateRequest = getDateChangeRequests(reservation.activity).find(
    (request) => request.status === "pending",
  );

  return (
    <>
      <DashboardBreadcrumbLabel label={`#${reservation.number}`} />
      {testReservation?.reservation?.id === id ? (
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
        storeName={store.name}
        storeSlug={store.slug}
        currency={currency}
        storeTimezone={storeTimezone}
        smsConfigured={smsConfigured}
        stripeConfigured={stripeConfigured}
        onlineDeposit={onlineDepositWay(onlineDepositOf(store))}
        onlinePayments={onlinePayments}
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
        }}
        stripeAccounts={stripeAccounts}
        customerNote={customerNote}
        canWrite={hasPermission(store.role, "write")}
        partialReturnEmailEnabled={partialReturnEmail.enabled && partialReturnEmail.email}
        // A unit goes into maintenance by the units' own right, and never from
        // a test reservation: its rehearsal holds no stock.
        partialReturnMaintenanceAllowed={
          hasPermission(store.role, "write") && testReservation?.reservation?.id !== id
        }
        // A return date the customer asks for: the counter's first open point
        // (Review opens the edit page, Decline under its chevron).
        dateRequest={
          dateRequest
            ? {
                id: dateRequest.id,
                dateLabel: formatStoreDate(
                  dateRequest.requestedEndDate,
                  storeTimezone,
                  "DATE_AT_TIME",
                  formatLocale,
                ),
                reason: dateRequest.reason ?? null,
              }
            : null
        }
      />
    </>
  );
}
