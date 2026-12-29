import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { and, eq } from "drizzle-orm";
import { CheckIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { db, reservations, stores } from "@louez/db";
import { withCustomerNotificationDefaults } from "@louez/types";
import { Button } from "@louez/ui";
import {
  DescriptionDetails,
  DescriptionItem,
  DescriptionList,
  DescriptionTerm,
} from "@louez/ui/components/description-list";
import { IconTile } from "@louez/ui/components/icon-tile";

import { AccountCard } from "@/components/storefront/account/account-card";
import { PaymentInstructionsCard } from "@/components/storefront/payment-instructions-card";
import { ReservationCartReset } from "@/components/storefront/account/reservation-cart-reset";
import { OutcomeHeader } from "@/components/storefront/ui/outcome-header";
import { Price } from "@/components/storefront/ui/price";
import { StorefrontLink } from "@/components/storefront/ui/storefront-link";
import { StorefrontSection } from "@/components/storefront/ui/storefront-section";
import { readCheckoutConfirmation } from "@/lib/customer-auth/checkout-confirmation";
import { getCustomerSession } from "@/lib/customer-auth/session";
import { getRequestFormatLocale } from "@/lib/i18n/format-locale.server";
import { getReservationConfirmationVariant } from "@/lib/reservation-mode";
import { reservationCurrency } from "@/lib/reservations/payment-billing-facts";
import { getPaymentInstructionsView } from "@/lib/reservations/util.payment-instructions";
import { generateStoreMetadata } from "@/lib/seo";
import { getStoreBySlug } from "@/lib/storefront/get-store-by-slug";
import { storefrontRedirect } from "@/lib/storefront-url";
import { formatStoreDate } from "@/lib/utils/store-date";

interface ConfirmationPageProps {
  params: Promise<{ slug: string; reservationId: string }>;
}

export const instant = false;

export const generateMetadata = async ({ params }: ConfirmationPageProps): Promise<Metadata> => {
  const { slug } = await params;
  const [store, t] = await Promise.all([
    getStoreBySlug(slug),
    getTranslations("storefront.confirmation"),
  ]);

  if (!store) {
    return { title: t("titleRequest") };
  }

  return generateStoreMetadata(store, {
    title: `${t("titleRequest")} - ${store.name}`,
    noIndex: true,
  });
};

/**
 * "Demande envoyée !": where a request sent from the checkout lands. Shown to
 * the browser that sent it (the pass the checkout left, see
 * `checkout-confirmation.ts`) or to the signed-in customer who owns it;
 * anyone else goes to the reservation page, behind the login.
 */
const ConfirmationPage = async ({ params }: ConfirmationPageProps) => {
  const { slug, reservationId } = await params;
  const store = await getStoreBySlug(slug);
  if (!store) notFound();

  const [pass, session, reservation, notificationRow, t, { intl: formatLocale }] =
    await Promise.all([
      readCheckoutConfirmation(store.id),
      getCustomerSession(store.id),
      db.query.reservations.findFirst({
        where: and(eq(reservations.id, reservationId), eq(reservations.storeId, store.id)),
        columns: {
          id: true,
          customerId: true,
          number: true,
          status: true,
          startDate: true,
          endDate: true,
          totalAmount: true,
          depositAmount: true,
          currency: true,
          outboundMethod: true,
          returnMethod: true,
        },
        with: {
          customer: { columns: { email: true } },
          items: { columns: { id: true, quantity: true, totalPrice: true, productSnapshot: true } },
          payments: true,
        },
      }),
      // Notification preferences stay out of the storefront store row: read here only.
      db.query.stores.findFirst({
        where: eq(stores.id, store.id),
        columns: { customerNotificationSettings: true },
      }),
      getTranslations("storefront.confirmation"),
      getRequestFormatLocale(),
    ]);

  const canSee =
    reservation !== undefined &&
    (pass?.reservationId === reservation.id || session?.customerId === reservation.customerId);
  if (!canSee) {
    // As prod's landing: the reservation behind the login, the cart emptied there.
    storefrontRedirect(
      slug,
      `/account/reservations/${encodeURIComponent(reservationId)}?event=requested`,
    );
  }

  const isRequest = getReservationConfirmationVariant(reservation.status) === "request";
  const timezone = store.settings?.timezone;
  const deposit = Number.parseFloat(reservation.depositAmount);
  const delivered = reservation.outboundMethod === "address";
  const collected = reservation.returnMethod === "address";
  const steps = isRequest
    ? [t("stepRequest1"), t("stepRequest2"), t(delivered ? "stepRequest3Delivery" : "stepRequest3")]
    : [
        t("stepPayment1"),
        t(delivered ? "stepPayment2Delivery" : "stepPayment2"),
        t("stepPayment3"),
      ];
  // Only say an email went out when the store sends that one.
  const emailPrefs = withCustomerNotificationDefaults(
    notificationRow?.customerNotificationSettings ?? null,
  )[isRequest ? "customer_request_received" : "customer_reservation_confirmed"];
  const emailSent = Boolean(emailPrefs?.enabled && emailPrefs.email);
  const paymentInstructions = getPaymentInstructionsView({
    store,
    reservation,
    currency: reservationCurrency(reservation.currency, store.settings),
  });

  return (
    <StorefrontSection width="narrow" contentClassName="flex flex-col gap-6">
      {/* Only right after sending the request, not when the owner comes back later. */}
      {pass?.reservationId === reservation.id && (
        <ReservationCartReset reservationId={reservation.id} outcome="requested" />
      )}
      <OutcomeHeader
        tone="success"
        icon={<CheckIcon />}
        title={isRequest ? t("titleRequest") : t("title")}
        description={isRequest ? t("subtitleRequest") : t("subtitle")}
      />

      <AccountCard title={t("reservationNumber", { number: reservation.number })}>
        <DescriptionList>
          <DescriptionItem className="flex-wrap gap-y-zero">
            <DescriptionTerm>{t(delivered ? "deliveryLabel" : "pickup")}</DescriptionTerm>
            <DescriptionDetails className="first-letter:uppercase">
              {formatStoreDate(reservation.startDate, timezone, "DATE_AT_TIME", formatLocale)}
            </DescriptionDetails>
          </DescriptionItem>
          <DescriptionItem className="flex-wrap gap-y-zero">
            <DescriptionTerm>{t(collected ? "returnDeliveryLabel" : "return")}</DescriptionTerm>
            <DescriptionDetails className="first-letter:uppercase">
              {formatStoreDate(reservation.endDate, timezone, "DATE_AT_TIME", formatLocale)}
            </DescriptionDetails>
          </DescriptionItem>
        </DescriptionList>

        <ul className="flex flex-col gap-m edge-t-s pt-xl text-body-m">
          {reservation.items.map((item) => (
            <li key={item.id} className="flex justify-between gap-xl">
              <span className="min-w-0">
                {item.productSnapshot.name} × {item.quantity}
              </span>
              <Price amount={Number.parseFloat(item.totalPrice)} size="sm" />
            </li>
          ))}
        </ul>

        <DescriptionList className="edge-t-s pt-xl">
          <DescriptionItem>
            <DescriptionTerm className="text-body-l font-medium text-foreground">
              {t("totalLabel")}
            </DescriptionTerm>
            <DescriptionDetails>
              <Price amount={Number.parseFloat(reservation.totalAmount)} size="lg" tone="primary" />
            </DescriptionDetails>
          </DescriptionItem>
          {deposit > 0 ? (
            <DescriptionItem>
              <DescriptionTerm>{t("depositLabel")}</DescriptionTerm>
              <DescriptionDetails>
                <Price amount={deposit} size="sm" />
              </DescriptionDetails>
            </DescriptionItem>
          ) : null}
          {emailSent ? (
            <DescriptionItem className="flex-wrap gap-y-zero">
              <DescriptionTerm>{t("confirmationSentTo")}</DescriptionTerm>
              <DescriptionDetails className="min-w-0 break-all">
                {reservation.customer.email}
              </DescriptionDetails>
            </DescriptionItem>
          ) : null}
        </DescriptionList>
      </AccountCard>

      {paymentInstructions ? (
        <PaymentInstructionsCard
          instructions={paymentInstructions}
          reservationNumber={reservation.number}
          storeName={store.name}
        />
      ) : null}

      <AccountCard title={t("whatNext")}>
        <ol className="flex flex-col gap-l text-body-m">
          {steps.map((step, index) => (
            <li key={step} className="flex items-start gap-l">
              <IconTile
                size="sm"
                shape="round"
                // The step to come first is the store's colour, the rest wait in grey.
                tone={index === 0 ? "primary" : "muted"}
                variant={index === 0 ? "solid" : "soft"}
                className="text-body-s font-medium tabular-nums"
              >
                {index + 1}
              </IconTile>
              <span className={index === 0 ? "pt-xs" : "pt-xs text-muted-foreground"}>{step}</span>
            </li>
          ))}
        </ol>
      </AccountCard>

      <div className="flex flex-col gap-m sm:flex-row sm:justify-center">
        <Button
          size="xl"
          className="h-12 w-full lg:h-10 sm:w-auto"
          render={
            <StorefrontLink href={`/account/reservations/${encodeURIComponent(reservation.id)}`} />
          }
        >
          {t("viewReservation")}
        </Button>
        <Button
          variant="outline"
          size="xl"
          className="h-12 w-full lg:h-10 sm:w-auto"
          render={<StorefrontLink href="/" />}
        >
          {t("backToStore")}
        </Button>
      </div>
    </StorefrontSection>
  );
};

export default ConfirmationPage;
