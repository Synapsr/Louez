import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { and, eq } from "drizzle-orm";
import { CheckIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { db, reservations } from "@louez/db";
import { Button } from "@louez/ui";

import { AccountCard } from "@/components/storefront/account/account-card";
import { ReservationCartReset } from "@/components/storefront/account/reservation-cart-reset";
import { OutcomeHeader } from "@/components/storefront/ui/outcome-header";
import { Price } from "@/components/storefront/ui/price";
import { StorefrontLink } from "@/components/storefront/ui/storefront-link";
import { StorefrontSection } from "@/components/storefront/ui/storefront-section";
import { readCheckoutConfirmation } from "@/lib/customer-auth/checkout-confirmation";
import { getCustomerSession } from "@/lib/customer-auth/session";
import { getRequestFormatLocale } from "@/lib/i18n/format-locale.server";
import { getReservationConfirmationVariant } from "@/lib/reservation-mode";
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

  const [pass, session, reservation, t, { intl: formatLocale }] = await Promise.all([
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
      },
      with: {
        customer: { columns: { email: true } },
        items: { columns: { id: true, quantity: true, totalPrice: true, productSnapshot: true } },
      },
    }),
    getTranslations("storefront.confirmation"),
    getRequestFormatLocale(),
  ]);

  const canSee =
    reservation !== undefined &&
    (pass?.reservationId === reservation.id || session?.customerId === reservation.customerId);
  if (!canSee) {
    storefrontRedirect(slug, `/account/reservations/${encodeURIComponent(reservationId)}`);
  }

  const isRequest = getReservationConfirmationVariant(reservation.status) === "request";
  const timezone = store.settings?.timezone;
  const deposit = Number.parseFloat(reservation.depositAmount);
  const steps = isRequest
    ? [t("stepRequest1"), t("stepRequest2"), t("stepRequest3")]
    : [t("stepPayment1"), t("stepPayment2"), t("stepPayment3")];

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
        <dl className="flex flex-col gap-2 text-sm">
          <div className="flex flex-wrap justify-between gap-x-4">
            <dt className="text-muted-foreground">{t("pickup")}</dt>
            <dd className="first-letter:uppercase">
              {formatStoreDate(reservation.startDate, timezone, "DATE_AT_TIME", formatLocale)}
            </dd>
          </div>
          <div className="flex flex-wrap justify-between gap-x-4">
            <dt className="text-muted-foreground">{t("return")}</dt>
            <dd className="first-letter:uppercase">
              {formatStoreDate(reservation.endDate, timezone, "DATE_AT_TIME", formatLocale)}
            </dd>
          </div>
        </dl>

        <ul className="flex flex-col gap-2 border-t pt-4 text-sm">
          {reservation.items.map((item) => (
            <li key={item.id} className="flex justify-between gap-4">
              <span className="min-w-0">
                {item.productSnapshot.name} × {item.quantity}
              </span>
              <Price amount={Number.parseFloat(item.totalPrice)} size="sm" />
            </li>
          ))}
        </ul>

        <dl className="flex flex-col gap-2 border-t pt-4 text-sm">
          <div className="flex items-baseline justify-between gap-4">
            <dt className="text-base font-medium">{t("totalLabel")}</dt>
            <dd>
              <Price amount={Number.parseFloat(reservation.totalAmount)} size="lg" tone="primary" />
            </dd>
          </div>
          {deposit > 0 ? (
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">{t("depositLabel")}</dt>
              <dd>
                <Price amount={deposit} size="sm" />
              </dd>
            </div>
          ) : null}
          <div className="flex flex-wrap justify-between gap-x-4">
            <dt className="text-muted-foreground">{t("confirmationSentTo")}</dt>
            <dd className="min-w-0 break-all font-medium">{reservation.customer.email}</dd>
          </div>
        </dl>
      </AccountCard>

      <AccountCard title={t("whatNext")}>
        <ol className="flex flex-col gap-3 text-sm">
          {steps.map((step, index) => (
            <li key={step} className="flex items-start gap-3">
              <span
                aria-hidden
                className={
                  index === 0
                    ? "flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-medium text-primary-foreground"
                    : "flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-xs text-muted-foreground"
                }
              >
                {index + 1}
              </span>
              <span className={index === 0 ? "pt-1" : "pt-1 text-muted-foreground"}>{step}</span>
            </li>
          ))}
        </ol>
      </AccountCard>

      <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
        <Button
          size="xl"
          className="h-12 w-full lg:h-10 sm:w-auto"
          render={<StorefrontLink href="/account" />}
        >
          {t("viewMyReservations")}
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
