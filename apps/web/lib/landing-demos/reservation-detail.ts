import type { BrowserCatalog } from "@/lib/demo/browser-catalog";
import type { ComponentProps } from "react";
import type { ReservationLocationSnapshot } from "@louez/types";
import type { ReservationStatus } from "@/app/(dashboard)/dashboard/reservations/reservations-types";
import type { UnifiedPaymentSection } from "@/app/(dashboard)/dashboard/reservations/[id]/unified-payment-section";
import type { ReservationInvoiceDocument } from "@/app/(dashboard)/dashboard/reservations/[id]/invoice-documents-card";
import type { RentalPeriodValue } from "@/components/storefront/date-picker/core/types";
import type { Locale } from "@/i18n/config";
import { createDemoActivities, getDemoReservationItems, type DemoBooking } from "./fixtures";
import { getDemoCustomer } from "./reservations";
import { getDemoText } from "./text";

const location: ReservationLocationSnapshot = {
  type: "primary",
  name: "Maison du Vélo",
  address: "12 rue des Cyclistes",
  city: "Nantes",
  postalCode: "44000",
  country: "FR",
};

export const createDemoReservationDetail = (
  booking: DemoBooking,
  period: RentalPeriodValue,
  index: number,
  status: ReservationStatus,
  locale?: Locale,
  catalog?: BrowserCatalog,
) => {
  const items = getDemoReservationItems(booking, locale, catalog?.products);
  const pickup = catalog
    ? {
        ...location,
        name: catalog.name,
        address: catalog.address,
        city: catalog.city,
        postalCode: catalog.postalCode,
      }
    : location;
  const text = getDemoText(locale);
  const paid = status !== "pending";
  const date = new Date(Math.min(Date.now(), period.start.getTime()));
  const activity = createDemoActivities(
    date,
    Number(items.subtotalAmount),
    Number(items.depositAmount),
    locale,
  );
  const returned = status === "completed";
  if (status === "ongoing" || returned) {
    activity.unshift({
      id: "demo-pickup",
      activityType: "picked_up",
      description: null,
      metadata: null,
      createdAt: new Date(date.getTime() - 30_000),
      user: null,
    });
  }
  if (returned) {
    activity.unshift({
      id: "demo-return",
      activityType: "returned",
      description: null,
      metadata: null,
      createdAt: date,
      user: null,
    });
  }
  // Shaped as `reservations.get` gives a row, the fields a demo does not use left empty.
  const unset = {
    currency: null,
    capturedAmount: null,
    authorizationExpiresAt: null,
    releaseOwedAt: null,
    stripeRefundId: null,
    stripePaymentIntentId: null,
    checkoutSessionId: null,
    processor: null,
    processorPaymentId: null,
    stripeAccountId: null,
    sessionSettledAt: null,
  };
  const payments: ComponentProps<typeof UnifiedPaymentSection>["payments"] = paid
    ? [
        {
          ...unset,
          id: `demo-payment-${index}`,
          amount: items.subtotalAmount,
          type: "rental",
          method: "stripe",
          status: "completed",
          createdAt: new Date(date.getTime() - 120_000),
          paidAt: new Date(date.getTime() - 120_000),
          notes: null,
          refundOfPaymentId: null,
        },
        {
          ...unset,
          id: `demo-hold-${index}`,
          amount: items.depositAmount,
          type: "deposit_hold",
          method: "stripe",
          status: returned ? "cancelled" : "authorized",
          createdAt: new Date(date.getTime() - 60_000),
          paidAt: null,
          notes: null,
          refundOfPaymentId: null,
        },
      ]
    : [];
  const invoices: ReservationInvoiceDocument[] = paid
    ? [
        {
          id: `demo-invoice-${index}`,
          number: `FAC-${date.getFullYear()}-${String(1042 + index)}`,
          type: "invoice",
          issueDate: date.toISOString().slice(0, 10),
          totalInclTax: items.subtotalAmount,
          currency: "EUR",
          transmissionStatus: "not_applicable",
        },
      ]
    : [];
  return {
    reservation: {
      ...items,
      id: `demo-reservation-${index}`,
      number: String(1042 + index),
      status,
      source: "online",
      startDate: period.start,
      endDate: period.end,
      createdAt: new Date(date.getTime() - 240_000),
      // Booked on the storefront, so the customer accepted the contract at checkout.
      signedAt: new Date(date.getTime() - 240_000),
      signatureMethod: "checkout" as const,
      contract: {
        status: "signed" as const,
        version: 1,
        signedDocumentVersion: 1,
        signerName: null,
        initiatedBy: null,
      },
      signedDocuments: [],
      totalAmount: items.subtotalAmount,
      customer: { ...getDemoCustomer(index), phone: null },
      payments,
      refunds: [],
      disputes: [],
      activity: paid ? activity : activity.slice(-1),
      depositStatus: returned ? "released" : paid ? "authorized" : "pending",
      depositAuthorizationExpiresAt:
        paid && !returned ? new Date(period.end.getTime() + 86_400_000) : null,
      stripePaymentMethodId: null,
      outboundMethod: "pickup",
      returnMethod: "pickup",
      pickupLocationSnapshot: pickup,
      returnLocationSnapshot: pickup,
      customerNotes: text.customerNotes,
      internalNotes: catalog ? null : text.internalNotes,
      insuredProductIds: [],
      sentEmails: paid ? ["confirmation"] : [],
    },
    invoices,
  };
};
