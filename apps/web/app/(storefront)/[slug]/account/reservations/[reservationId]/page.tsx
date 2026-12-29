import { listReservationItemDetails } from "@louez/api/services/customer-fields-online";
import { listReservationOnlineRefunds } from "@louez/api/services/reservation-refunds";
import { readContractState } from "@louez/api/services/signed-documents";
import { canCustomerEditReservationDetails, toAccountCustomerField } from "@louez/validations";

import { ReservationPageView } from "@/components/storefront/account/reservation-page-view";
import { getExtensionAttempt } from "@/lib/reservations/extension.types";

import { buildCalendarLinks } from "@/lib/reservations/util.calendar-links";

import { canRequestDateChange, getDateChangeRequests } from "@louez/validations";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { and, count, desc, eq, inArray } from "drizzle-orm";
import { getTranslations } from "next-intl/server";

import {
  db,
  documents,
  inspectionItems,
  inspectionPhotos,
  inspections,
  invoices,
  reservations,
} from "@louez/db";

import { ReservationCartReset } from "@/components/storefront/account/reservation-cart-reset";
import { cartResetOutcome } from "@/components/storefront/account/util.cart-reset-outcome";
import type { ReservationDepositView } from "@/components/storefront/account/reservation-deposit-card";
import type { ReservationInspectionView } from "@/components/storefront/account/reservation-inspections-card";

import {
  isClosedReservationStatus,
  toReservationStatus,
} from "@/components/storefront/account/reservation-status.constants";

import type { ReservationUpdateView } from "@/components/storefront/account/reservation-updates-card";

import { PaymentInstructionsCard } from "@/components/storefront/payment-instructions-card";
import { DemoOwnerSideCard } from "@/components/storefront/account/demo-owner-side-card";
import { ReviewPromptCard } from "@/components/storefront/review-prompt-card";

import { StorefrontPageRefresh } from "@/components/storefront/ui/storefront-page-refresh";

import { requireCustomerSession } from "@/lib/customer-auth/require-customer-session";
import { parseReservationOutcomeEvent } from "@/lib/customer-auth/util.account-redirect";
import { buildReviewUrl } from "@/lib/google-places";
import { getRequestFormatLocale } from "@/lib/i18n/format-locale.server";
import { getReservationInsuredProductIds } from "@/lib/reservations/get-insured-product-ids";
import { reservationCurrency } from "@/lib/reservations/payment-billing-facts";
import {
  canAuthorizeDepositOnline,
  depositStateKey,
  getCustomerDepositView,
  isDepositImprint,
  onlineDepositWay,
} from "@/lib/reservations/util.customer-deposit";
import {
  getCustomerPaymentRows,
  getDamageFees,
  getReservationPaymentStatus,
  readPaymentRow,
  refundedPaymentState,
  refundStatusByRow,
} from "@/lib/reservations/util.payment-status";
import { getRentalBalance, isReservationItemInsured } from "@louez/utils";
import {
  canTakeOnlinePayments,
  onlineDepositOf,
  depositCollectorOf,
} from "@louez/payments/collector";
import { PROCESSOR_MANIFESTS } from "@louez/payments/manifests";
import { getReservationActions } from "@/lib/reservations/util.reservation-actions";
import { getReservationUpdates } from "@/lib/reservations/util.reservation-updates";
import { getCheckoutFailure } from "@/lib/reservations/util.checkout-failure";
import {
  formatFulfillmentPlaceLine,
  getFulfillmentPlaceKey,
  resolveReservationFulfillment,
  type FulfillmentLeg,
  type FulfillmentPlace,
} from "@/lib/reservations/util.reservation-fulfillment";
import { getPaymentInstructionsView } from "@/lib/reservations/util.payment-instructions";
import { toReservationTotalsAmounts } from "@/lib/reservations/util.reservation-totals-rows";
import { generateStoreMetadata } from "@/lib/seo";
import { getStoreBySlug } from "@/lib/storefront/get-store-by-slug";
import { getStorefrontUrl } from "@/lib/storefront-url";
import { formatStoreDate, formatStoreDateRange } from "@/lib/utils/store-date";

import { ReservationRentalDetails } from "./reservation-rental-details";
import type { RentalDetailsData } from "./reservation-rental-details.types";

// Private page data is cached only in this browser for thirty seconds.
export const unstable_dynamicStaleTime = 30;

/**
 * What `storefront.customerFields.reservationDetails` answers, read on the
 * server for the first paint: the units' recorded details, fields the
 * checkout asks only.
 */
const getRentalDetails = async (
  storeId: string,
  reservation: { id: string; status: string; startDate: Date },
): Promise<RentalDetailsData> => {
  const views = await listReservationItemDetails({
    storeId,
    reservationId: reservation.id,
    audience: "customer",
  });
  return {
    editable: canCustomerEditReservationDetails(reservation, new Date()),
    items: views.map((view) => ({ ...view, fields: view.fields.map(toAccountCustomerField) })),
  };
};

interface ReservationDetailPageProps {
  params: Promise<{ slug: string; reservationId: string }>;
  searchParams: Promise<{ event?: string | string[]; session_id?: string | string[] }>;
}

/**
 * The one post-reservation destination: outcome banner (`?event=`), status,
 * actions, period and progress, items, history, deposit, payments,
 * condition reports, invoices, store contact.
 */
// A customer's reservation: private, reached through a signed link. The
// path is disallowed in robots.txt, but a shared link still lands it in the
// index unless the page says no itself.
export const generateMetadata = async ({
  params,
}: ReservationDetailPageProps): Promise<Metadata> => {
  const { slug } = await params;
  const [store, t] = await Promise.all([
    getStoreBySlug(slug),
    getTranslations("storefront.account"),
  ]);

  if (!store) {
    return { title: t("reservationDetail") };
  }

  return generateStoreMetadata(store, {
    title: `${t("reservationDetail")} - ${store.name}`,
    noIndex: true,
  });
};

export default async function ReservationDetailPage({
  params,
  searchParams,
}: ReservationDetailPageProps) {
  const [{ slug, reservationId }, query] = await Promise.all([params, searchParams]);
  const store = await getStoreBySlug(slug);
  if (!store) notFound();

  const reservationPath = `/account/reservations/${reservationId}`;
  const [session, t, { intl: formatLocale }] = await Promise.all([
    requireCustomerSession(store, reservationPath),
    getTranslations("storefront.account"),
    getRequestFormatLocale(),
  ]);

  const [reservation, invoiceRows] = await Promise.all([
    db.query.reservations.findFirst({
      where: and(
        eq(reservations.id, reservationId),
        eq(reservations.storeId, store.id),
        eq(reservations.customerId, session.customerId),
      ),
      with: {
        items: true,
        payments: true,
        activity: {
          columns: {
            id: true,
            metadata: true,
            description: true,
            activityType: true,
            createdAt: true,
          },
          orderBy: (activity, { desc }) => [desc(activity.createdAt)],
        },
      },
    }),
    db
      .select({
        id: invoices.id,
        number: invoices.number,
        type: invoices.type,
        issueDate: invoices.issueDate,
        totalInclTax: invoices.totalInclTax,
        currency: invoices.currency,
      })
      .from(invoices)
      .innerJoin(documents, eq(documents.id, invoices.documentId))
      .where(
        and(
          eq(invoices.reservationId, reservationId),
          eq(invoices.storeId, store.id),
          eq(invoices.customerId, session.customerId),
        ),
      )
      .orderBy(desc(invoices.issueDate), desc(invoices.createdAt)),
  ]);

  if (!reservation) notFound();

  const [insuredProductIds, rentalDetails, inspectionRows, onlineRefunds] = await Promise.all([
    getReservationInsuredProductIds(reservation),
    getRentalDetails(store.id, reservation),
    db
      .select({
        id: inspections.id,
        type: inspections.type,
        hasDamage: inspections.hasDamage,
        estimatedDamageCost: inspections.estimatedDamageCost,
        performedAt: inspections.performedAt,
        signedAt: inspections.signedAt,
        updatedAt: inspections.updatedAt,
      })
      .from(inspections)
      .where(
        and(
          eq(inspections.reservationId, reservationId),
          eq(inspections.storeId, store.id),
          inArray(inspections.status, ["completed", "signed"]),
        ),
      ),
    // Whether Stripe has settled each refund: one still processing is not money back yet.
    listReservationOnlineRefunds(db, store.id, reservation.id, reservation.payments),
  ]);
  const refundStatuses = refundStatusByRow(onlineRefunds);
  const photoCounts =
    inspectionRows.length > 0
      ? await db
          .select({
            inspectionId: inspectionItems.inspectionId,
            photos: count(inspectionPhotos.id),
          })
          .from(inspectionPhotos)
          .innerJoin(inspectionItems, eq(inspectionItems.id, inspectionPhotos.inspectionItemId))
          .where(
            inArray(
              inspectionItems.inspectionId,
              inspectionRows.map((row) => row.id),
            ),
          )
          .groupBy(inspectionItems.inspectionId)
      : [];
  const cancellation = reservation.activity.find((row) => row.activityType === "cancelled");
  const cancelledRequest =
    reservation.status === "cancelled" &&
    cancellation?.metadata?.source === "customer_request_cancellation";
  const dateRequest = getDateChangeRequests(reservation.activity)[0] ?? null;
  const timezone = store.settings?.timezone;
  const formatDate = (date: Date | string, preset: "SHORT_DATE" | "DATE_AT_TIME") =>
    formatStoreDate(date, timezone, preset, formatLocale);

  const status = toReservationStatus(reservation.status);
  const currency = reservationCurrency(reservation.currency, store.settings);
  const rentalBalance = getRentalBalance(reservation, currency);
  const paymentInstructions = getPaymentInstructionsView({ store, reservation, currency });
  const damageFees = getDamageFees(reservation.payments);
  // The payment the landing names by its session; nothing for a link that names none.
  const paymentStatus = getReservationPaymentStatus(reservation.payments, query.session_id);
  // A test reservation is never paid or held online (lib/test-reservations): no
  // payment and no deposit button.
  // Signed already, unless its terms changed since: the new version is to sign.
  const contract = await readContractState(reservation.id);
  const actions = getReservationActions({
    status: reservation.status,
    rentalDue: rentalBalance.due,
    isSigned: contract?.status === "signed",
    onlinePayment: !reservation.isTest && canTakeOnlinePayments(store),
  });
  const event = parseReservationOutcomeEvent(query.event);
  const depositWay = onlineDepositWay(reservation.isTest ? null : onlineDepositOf(store));
  const collector = depositCollectorOf(store);

  const depositView = getCustomerDepositView(reservation);
  const deposit: ReservationDepositView | null = (() => {
    switch (depositView.kind) {
      case "not_required":
        return null;
      case "to_provide":
        return { kind: "to_provide", amount: depositView.amount, online: depositWay };
      case "held":
        return {
          kind: "held",
          amount: depositView.amount,
          expiresLabel: depositView.expiresAt
            ? formatDate(depositView.expiresAt, "SHORT_DATE")
            : null,
          imprint: depositView.imprint,
        };
      case "captured":
        return {
          kind: "captured",
          amount: depositView.amount,
          capturedAmount: depositView.capturedAmount,
          releasedAmount: depositView.releasedAmount,
          reason: depositView.reason,
          capturedLabel: depositView.capturedAt
            ? formatDate(depositView.capturedAt, "SHORT_DATE")
            : null,
          collecting: depositView.collecting,
        };
      case "collected":
        return {
          kind: "collected",
          amount: depositView.amount,
          method: depositView.method,
          receivedLabel: depositView.receivedAt
            ? formatDate(depositView.receivedAt, "SHORT_DATE")
            : null,
        };
      case "returned":
        return {
          kind: "returned",
          amount: depositView.amount,
          returnedAmount: depositView.returnedAmount,
          method: depositView.method,
          returnedLabel: depositView.returnedAt
            ? formatDate(depositView.returnedAt, "SHORT_DATE")
            : null,
          partial: depositView.partial,
        };
      default:
        return depositView;
    }
  })();
  const depositAuthorization = canAuthorizeDepositOnline({
    view: depositView,
    status: reservation.status,
    startDate: reservation.startDate,
    way: depositWay,
  })
    ? {
        storeSlug: slug,
        reservationId,
        way: depositWay ?? "hold",
        processorName:
          collector?.kind === "processor"
            ? PROCESSOR_MANIFESTS[collector.processor].name
            : "Stripe",
      }
    : null;

  const updates: ReservationUpdateView[] = getReservationUpdates(
    reservation.activity,
    reservation.payments,
  ).map((update) => ({
    id: update.id,
    kind: update.kind,
    dateLabel: formatDate(update.at, "DATE_AT_TIME"),
    amount: "amount" in update ? update.amount : null,
    paymentType: update.kind === "payment_added" ? update.paymentType : undefined,
    byCustomer: update.kind === "cancelled" ? update.byCustomer : undefined,
    note:
      update.kind === "rejected" || update.kind === "deposit_captured"
        ? update.reason
        : update.kind === "inspection_damage_detected"
          ? update.description
          : null,
    periodLabel:
      update.kind === "modified" && update.startDate && update.endDate
        ? formatStoreDateRange(update.startDate, update.endDate, timezone, formatLocale)
        : update.kind === "extension_confirmed"
          ? formatStoreDateRange(reservation.startDate, update.endDate, timezone, formatLocale)
          : null,
  }));

  const inspectionViews: ReservationInspectionView[] = inspectionRows
    .sort((a, b) => (a.type === b.type ? 0 : a.type === "departure" ? -1 : 1))
    .map((row) => ({
      id: row.id,
      type: row.type,
      dateLabel: formatDate(row.performedAt ?? row.updatedAt, "DATE_AT_TIME"),
      signedLabel: row.signedAt ? formatDate(row.signedAt, "DATE_AT_TIME") : null,
      hasDamage: row.hasDamage,
      estimatedDamageCost:
        row.estimatedDamageCost === null ? null : Number.parseFloat(row.estimatedDamageCost),
      photoCount: photoCounts.find((entry) => entry.inspectionId === row.id)?.photos ?? 0,
      href: getStorefrontUrl(slug, `${reservationPath}/inspections/${row.id}`),
    }));

  const fulfillment = resolveReservationFulfillment({ reservation, store });
  const pickupDateLabel = formatDate(reservation.startDate, "DATE_AT_TIME");
  const returnDateLabel = formatDate(reservation.endDate, "DATE_AT_TIME");
  const placeName = (place: FulfillmentPlace, leg: FulfillmentLeg) => {
    const key = getFulfillmentPlaceKey(place, leg);
    return key ? t(`fulfillment.${key}`) : (place.name ?? t("fulfillment.storeFallback"));
  };
  const pickupPlaceLine = formatFulfillmentPlaceLine(
    fulfillment.pickup,
    placeName(fulfillment.pickup, "pickup"),
  );
  const dropoffPlaceLine = formatFulfillmentPlaceLine(
    fulfillment.dropoff,
    placeName(fulfillment.dropoff, "dropoff"),
  );

  const reviewSettings = store.reviewBoosterSettings;
  const reviewUrl =
    status === "completed" &&
    reservation.returnedAt &&
    reviewSettings?.showReviewPromptInPortal &&
    reviewSettings.googlePlaceId
      ? buildReviewUrl(reviewSettings.googlePlaceId)
      : null;

  return (
    <>
      <StorefrontPageRefresh renderedAt={Date.now()} />
      <ReservationCartReset
        reservationId={reservation.id}
        outcome={cartResetOutcome(event, paymentStatus)}
      />
      <ReservationPageView
        number={reservation.number}
        isTest={reservation.isTest}
        status={status}
        cancelledRequest={cancelledRequest}
        periodLabel={formatStoreDateRange(
          reservation.startDate,
          reservation.endDate,
          timezone,
          formatLocale,
        )}
        calendarLinks={buildCalendarLinks({
          title: `${store.name} — ${t("reservationNumber", { number: reservation.number })}`,
          description: [
            ...reservation.items.map((item) => `${item.quantity} × ${item.productSnapshot.name}`),
            "",
            t("fulfillment.calendarPickup", {
              when: pickupDateLabel,
              place: pickupPlaceLine,
            }),
            t("fulfillment.calendarReturn", {
              when: returnDateLabel,
              place: dropoffPlaceLine,
            }),
          ].join("\n"),
          startDate: reservation.startDate.toISOString(),
          endDate: reservation.endDate.toISOString(),
          timezone: timezone ?? "UTC",
          location: pickupPlaceLine,
        })}
        reviewPrompt={
          reviewUrl ? <ReviewPromptCard storeName={store.name} reviewUrl={reviewUrl} /> : null
        }
        demoPrompt={
          store.demoVertical ? <DemoOwnerSideCard reservationId={reservation.id} /> : null
        }
        paymentInstructions={
          paymentInstructions ? (
            <PaymentInstructionsCard
              instructions={paymentInstructions}
              reservationNumber={reservation.number}
              storeName={store.name}
            />
          ) : null
        }
        rentalDetails={
          <ReservationRentalDetails reservationId={reservationId} initialData={rentalDetails} />
        }
        outcome={{
          // A payment's landing names its session: its banner shows only that
          // payment, received or on its way, whatever the rental's status, since the
          // balance is paid until after the rental; nothing when it names none.
          event:
            event === "paid"
              ? paymentStatus === "unpaid" || isClosedReservationStatus(status)
                ? null
                : event
              : status === "pending" || status === "confirmed"
                ? event
                : null,
          paymentStatus: paymentStatus,
        }}
        statusCard={{
          status: status,
          cancelledRequest: cancelledRequest,
          rentalPaid: rentalBalance.paid,
          rentalDue: rentalBalance.due,
          currency,
          checkoutFailure: getCheckoutFailure(reservation.status, reservation.activity),
          paymentRequired: status === "confirmed" && actions.canPay,
          customerEmail: session.customer.email,
        }}
        actions={{
          storeSlug: slug,
          reservationId: reservationId,
          actions: actions,
          hasPayment: reservation.payments.some((payment) =>
            ["completed", "authorized"].includes(payment.status),
          ),
          paysBalance: rentalBalance.paid > 0,
          contractHref: getStorefrontUrl(slug, `${reservationPath}/contract`),
        }}
        fulfillment={{
          fulfillment: fulfillment,
          pickupDateLabel: pickupDateLabel,
          returnDateLabel: returnDateLabel,
        }}
        timeline={{
          status: status,
          cancelledRequest: cancelledRequest,
          closedLabel: cancellation ? formatDate(cancellation.createdAt, "DATE_AT_TIME") : null,
          createdLabel: formatDate(reservation.createdAt, "DATE_AT_TIME"),
          pickedUpLabel: reservation.pickedUpAt
            ? formatDate(reservation.pickedUpAt, "DATE_AT_TIME")
            : null,
          returnedLabel: reservation.returnedAt
            ? formatDate(reservation.returnedAt, "DATE_AT_TIME")
            : null,
        }}
        items={{
          items: reservation.items.map((item) => ({
            id: item.id,
            name: item.productSnapshot.name,
            imageUrl: item.productSnapshot.images?.[0] ?? null,
            quantity: item.quantity,
            unitPrice: Number.parseFloat(item.unitPrice),
            totalPrice: Number.parseFloat(item.totalPrice),
            insured: isReservationItemInsured(item, insuredProductIds),
          })),
          totals: toReservationTotalsAmounts({ ...reservation, depositAmount: null }),
          deposit: Number.parseFloat(reservation.depositAmount),
          depositLabel:
            deposit === null ? null : t(`depositCard.states.${depositStateKey(deposit)}.badge`),
          damageFees: damageFees,
          amountPaid: rentalBalance.paid,
          remainingDue: rentalBalance.due,
          isUnsettled: rentalBalance.paid === 0 && !isClosedReservationStatus(status),
          notes: reservation.customerNotes,
          currency,
        }}
        updates={{
          updates: updates,
        }}
        deposit={
          deposit
            ? {
                deposit: deposit,
                authorize: depositAuthorization,
              }
            : null
        }
        returnDateRequest={{
          extension: reservation.activity.flatMap((row) => {
            const value = getExtensionAttempt(row.metadata);
            return value
              ? [
                  {
                    id: row.id,
                    status: value.status,
                    expiresMs: value.expiresMs,
                    supplement: value.supplement,
                    currency: value.currency,
                    requestedEndMs: value.requestedEndMs,
                  },
                ]
              : [];
          })[0],
          storeSlug: slug,
          reservationId: reservationId,
          startDate: reservation.startDate.toISOString(),
          initialEndDate: formatStoreDate(
            reservation.endDate,
            timezone,
            "yyyy-MM-dd'T'HH:mm",
            formatLocale,
          ),
          timezone: timezone ?? "UTC",
          eligible: canRequestDateChange(status),
          request: dateRequest,
          requestedDateLabel: dateRequest
            ? formatDate(dateRequest.requestedEndDate, "DATE_AT_TIME")
            : null,
        }}
        payments={{
          payments: getCustomerPaymentRows(
            reservation.payments,
            reservation.depositPaymentIntentId,
            refundStatuses,
          ).map((payment) => ({
            id: payment.id,
            type: payment.type,
            method: payment.method,
            status: payment.status,
            amount: Number.parseFloat(payment.amount),
            imprint: isDepositImprint([payment]),
            dateLabel: formatDate(payment.paidAt ?? payment.createdAt, "SHORT_DATE"),
            note: ["deposit_capture", "damage"].includes(payment.type) ? payment.notes : null,
            reading: readPaymentRow(payment, refundStatuses),
            refunded:
              payment.status === "refunded"
                ? refundedPaymentState(payment, reservation.payments, onlineRefunds)
                : null,
          })),
        }}
        inspections={{
          inspections: inspectionViews,
        }}
        invoices={{
          invoices: invoiceRows.map((invoice) => ({
            id: invoice.id,
            number: invoice.number,
            type: invoice.type,
            amount: Number(invoice.totalInclTax),
            currency: invoice.currency,
            dateLabel: formatStoreDate(
              `${invoice.issueDate}T12:00:00Z`,
              "UTC",
              "SHORT_DATE",
              formatLocale,
            ),
            href: getStorefrontUrl(slug, `${reservationPath}/invoices/${invoice.id}`),
          })),
        }}
        contact={{
          storeName: store.name,
          email: store.email,
          phone: store.phone,
          address: store.address,
        }}
      />
    </>
  );
}
