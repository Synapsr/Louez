import { InfoIcon } from "lucide-react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";

import type { Metadata } from "next";

import { and, eq } from "drizzle-orm";

import { db, reservations } from "@louez/db";
import { Button } from "@louez/ui";

import { OutcomeHeader } from "@/components/storefront/ui/outcome-header";
import { Price } from "@/components/storefront/ui/price";
import { SectionHeader } from "@/components/storefront/ui/section-header";
import { StorefrontLink } from "@/components/storefront/ui/storefront-link";
import { StorefrontSection } from "@/components/storefront/ui/storefront-section";
import { getRequestFormatLocale } from "@/lib/i18n/format-locale.server";
import { formatCurrency } from "@/lib/utils";
import { getStoreBySlug } from "@/lib/storefront/get-store-by-slug";
import { DEMO_VISITOR_EMAIL } from "@/lib/demo/demo-checkout";
import { simulatedPaymentAmount } from "@/lib/test-reservations/simulate-payment";
import {
  getStorefrontTestMode,
  isOwnTestReservation,
} from "@/lib/test-reservations/storefront-test-mode";

import { SimulatePaymentButton } from "./simulate-payment-button";

interface TestPaymentPageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ reservation?: string }>;
}

export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * The payment page of a test reservation in a store that takes payment online
 * (lib/test-reservations): the amount the checkout would charge, the deposit, and
 * one button that simulates the payment. No card, no Stripe, nothing charged.
 */
const TestPaymentPage = async ({ params, searchParams }: TestPaymentPageProps) => {
  const [{ slug }, { reservation: reservationId }] = await Promise.all([params, searchParams]);
  const store = await getStoreBySlug(slug);
  if (!store) notFound();

  // A demo store's bookings (lib/demo) are all paid here: no test mode to hold.
  const demo = Boolean(store.demoVertical);
  const [t, tErrors, testMode] = await Promise.all([
    getTranslations("storefront.testMode.payment"),
    getTranslations("errors"),
    demo ? Promise.resolve(null) : getStorefrontTestMode(store.id),
  ]);

  if (!testMode && !demo) {
    return (
      <StorefrontSection width="narrow">
        <OutcomeHeader tone="info" icon={<InfoIcon />} title={tErrors("testModeRequired")}>
          <Button
            variant="outline"
            size="xl"
            className="h-12 w-full lg:h-10 sm:w-auto"
            render={<StorefrontLink href="/" />}
          >
            {store.name}
          </Button>
        </OutcomeHeader>
      </StorefrontSection>
    );
  }

  const reservation = reservationId
    ? await db.query.reservations.findFirst({
        where: and(
          eq(reservations.id, reservationId),
          eq(reservations.storeId, store.id),
          ...(demo ? [] : [eq(reservations.isTest, true)]),
        ),
        columns: {
          id: true,
          number: true,
          status: true,
          totalAmount: true,
          depositAmount: true,
          currency: true,
        },
        with: { customer: { columns: { email: true } } },
      })
    : undefined;
  // Only the member who started it sees it: another member's test is not found.
  if (
    !reservation ||
    !(demo
      ? reservation.customer.email === DEMO_VISITOR_EMAIL
      : testMode && isOwnTestReservation(testMode, reservation.customer.email))
  ) {
    notFound();
  }

  if (reservation.status !== "pending") {
    return (
      <StorefrontSection width="narrow">
        <OutcomeHeader tone="info" icon={<InfoIcon />} title={t("notPending")}>
          <SimulatePaymentButton
            slug={store.slug}
            reservationId={reservation.id}
            label={t("viewReservation")}
          />
        </OutcomeHeader>
      </StorefrontSection>
    );
  }

  const { amount, currency } = simulatedPaymentAmount({
    totalAmount: reservation.totalAmount,
    currency: reservation.currency,
    depositPercentage: store.settings?.onlinePaymentDepositPercentage,
    storeCurrency: store.settings?.currency,
  });
  const deposit = Number.parseFloat(reservation.depositAmount);
  const formatLocale = await getRequestFormatLocale();
  const formatMoney = (value: number) => formatCurrency(value, currency, formatLocale.intl);

  return (
    <StorefrontSection width="narrow">
      <SectionHeader
        level="h1"
        align="center"
        title={t("title")}
        description={t("reservation", { number: reservation.number })}
      />
      <div className="flex flex-col gap-xl corner-xl bg-card p-xl shadow-card sm:p-xxl">
        <div className="flex flex-col items-center gap-xs corner-xl bg-muted p-xl text-center">
          <span className="text-body-s text-muted-foreground">{t("amountDue")}</span>
          <Price amount={amount} currency={currency} size="xl" />
        </div>
        {deposit > 0 ? (
          <p className="flex justify-between gap-l text-body-m">
            <span>
              {t("deposit")}{" "}
              <span className="text-muted-foreground">
                · {demo ? t("depositNoteDemo") : t("depositNote")}
              </span>
            </span>
            <span className="tabular-nums">{formatMoney(deposit)}</span>
          </p>
        ) : null}
        <p className="text-pretty text-body-m text-muted-foreground">{t("description")}</p>
        <SimulatePaymentButton
          slug={store.slug}
          reservationId={reservation.id}
          label={t("submit")}
        />
      </div>
    </StorefrontSection>
  );
};

export default TestPaymentPage;
