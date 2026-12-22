"use client";

import { useState, useTransition } from "react";

import Link from "next/link";

import { useMutation } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";

import { Alert, AlertDescription, Badge, Button } from "@louez/ui";
import { SegmentedControl, SegmentedControlItem } from "@louez/ui/components/segmented-control";
import { cn } from "@louez/utils";

import { BillingCardVisual } from "@/app/(dashboard)/dashboard/settings/billing/billing-card-visual";
import { BillingEmpty } from "@/app/(dashboard)/dashboard/settings/billing/billing-empty";
import { BillingStatementsDrawing } from "@/app/(dashboard)/dashboard/settings/billing/billing-illustrations";
import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";
import ultraStyles from "@/components/dashboard/ultra/ultra-look.module.css";
import { UltraMark } from "@/components/dashboard/ultra/ultra-mark";
import { readAffiliateReferral } from "@/lib/acquisition/klibon-browser";
import type { VisiblePlanTerms } from "@/lib/billing/plan-terms";
import { subscriptionMutations } from "@/lib/queries/subscription.queries";
import { cardPrice, proposalFor } from "./util.offer-price";
import { formatPlanPrice, type Currency } from "@/lib/plans.shared";

import type { PayAsYouGoPlanOffer } from "./pay-as-you-go-plans";
import { PlanCardFeatures } from "./plan-card-features";
import { PLAN_UPGRADE_PARAM } from "./util.plan-button";
import { planErrorText } from "./util.plan-error";

interface BandSummary {
  from: number;
  to: number | null;
  priceCents: number;
}

interface InvoiceSummary {
  billingMonth: string;
  locationCount: number;
  grossAmountCents: number;
  collectedAtSourceCents: number;
  invoicedAmountCents: number;
  currency: string;
  status: "open" | "paid" | "failed" | "void";
  paidAt: Date | string | null;
}

interface PayAsYouGoSummaryProps {
  billingMonth: string;
  locationCount: number;
  collectedAtSourceCents: number;
  dueCents: number;
  currency: string;
  flatRateCents: number | null;
  bands: BandSummary[];
  hasPaymentMethod: boolean;
  invoices: InvoiceSummary[];
  freeReservationsRemaining: number;
  freeReservationsGranted: number;
  offer?: VisiblePlanTerms | null;
  /** The paid plans to move to, priced in `planCurrency` (getPayAsYouGoPlanOffers). */
  plans: PayAsYouGoPlanOffer[];
  planCurrency: Currency;
  /** Whether the plans list their monthly AI credits. */
  aiCreditsEnabled: boolean;
  /** The store's discount on plans, in percent, for `discountDurationMonths` (0: for good). */
  discountPercent: number;
  discountDurationMonths: number;
  /** A live subscription changes plan on the plan page instead of a new Checkout. */
  hasLiveSubscription: boolean;
}

const INVOICE_BADGE_VARIANT: Record<
  InvoiceSummary["status"],
  "success" | "pending" | "failed" | "expired"
> = {
  paid: "success",
  open: "pending",
  failed: "failed",
  void: "expired",
};

const INVOICE_STATUS_KEY: Record<InvoiceSummary["status"], string> = {
  paid: "statusPaid",
  open: "statusOpen",
  failed: "statusFailed",
  void: "statusVoid",
};

/** Past this many, the welcome reservations show as a bar rather than one square each. */
const MAX_FREE_SQUARES = 30;

/** The open-ended last tier gets this share of the ladder, against the closed tiers' sizes. */
const OPEN_TIER_SHARE = 0.4;

/**
 * A pay-as-you-go store's plan page. What it pays comes first, large: the rate of its
 * next rental this month (the graduated ladder drawn under it, filled as the month's
 * rentals climb it) or the flat rate. Then the month's three figures, what is given
 * (the welcome reservations, one square each) and what is missing (a card), as rows,
 * and the two plans side by side with their own buttons, Ultra in its night card.
 * Last, the invoices.
 */
export function PayAsYouGoSummary({
  billingMonth,
  locationCount,
  collectedAtSourceCents,
  dueCents,
  currency,
  flatRateCents,
  bands,
  hasPaymentMethod,
  invoices,
  freeReservationsRemaining,
  freeReservationsGranted,
  plans,
  offer = null,
  planCurrency,
  aiCreditsEnabled,
  discountPercent,
  discountDurationMonths,
  hasLiveSubscription,
}: PayAsYouGoSummaryProps) {
  const t = useTranslations("dashboard.settings.subscription.payAsYouGo");
  const tPlan = useTranslations("dashboard.settings.subscription");
  const locale = useLocale();
  const [isPending, startTransition] = useTransition();
  const [portalError, setPortalError] = useState(false);
  const createCheckout = useMutation(subscriptionMutations.createCheckout());
  const openBillingPortal = useMutation(subscriptionMutations.openBillingPortal());
  const tErrors = useTranslations("errors");
  const proposed =
    !hasLiveSubscription && (offer?.state === "available" || offer?.state === "checkout")
      ? offer
      : null;
  const [isYearly, setIsYearly] = useState(proposed?.interval === "yearly");
  const [checkoutPlan, setCheckoutPlan] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const hasDiscount = discountPercent > 0 && !proposed;

  // The plan's Stripe Checkout, straight from its card.
  const handleCheckout = async (planSlug: string) => {
    setCheckoutPlan(planSlug);
    setCheckoutError(null);
    try {
      const { url } = await createCheckout.mutateAsync({
        planSlug,
        interval: isYearly ? "yearly" : "monthly",
        offerVersion: proposalFor(proposed, planSlug, isYearly)?.version,
        affiliateReferral: readAffiliateReferral(),
      });
      if (url) {
        window.location.href = url;
        return;
      }
      setCheckoutError(tErrors("generic"));
    } catch (error) {
      setCheckoutError(planErrorText(error, tPlan, tErrors));
    }
    setCheckoutPlan(null);
  };

  const money = (cents: number, code = currency) =>
    new Intl.NumberFormat(locale, {
      style: "currency",
      currency: code.toUpperCase(),
    }).format(cents / 100);

  // Month boundaries are anchored at 00:00 UTC, so format in UTC to avoid showing
  // the previous day/month to viewers in negative-offset timezones.
  const monthLabel = (yyyymm: string) =>
    new Intl.DateTimeFormat(locale, {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${yyyymm}-01T00:00:00Z`));

  const dateLabel = (value: Date | string, withYear = true) =>
    new Intl.DateTimeFormat(locale, {
      day: "numeric",
      month: "long",
      ...(withYear ? { year: "numeric" } : {}),
      timeZone: "UTC",
    }).format(new Date(value));

  // First day of the month following the current billing month (the charge date).
  const [year, month] = billingMonth.split("-").map(Number);
  const nextBillingDate = new Date(Date.UTC(year, month, 1));

  const handleManageBilling = () => {
    setPortalError(false);
    startTransition(async () => {
      try {
        const { url } = await openBillingPortal.mutateAsync({});
        if (url) {
          window.location.href = url;
        } else {
          setPortalError(true);
        }
      } catch {
        setPortalError(true);
      }
    });
  };

  // The rate the next rental of the month pays: its tier on the ladder, or the flat rate.
  const nextRental = locationCount + 1;
  const currentBand =
    bands.find((band) => nextRental >= band.from && (band.to === null || nextRental <= band.to)) ??
    bands.at(-1);
  const rateCents = flatRateCents ?? currentBand?.priceCents ?? null;

  // Each tier's share of the ladder and how far the month's rentals have filled it.
  const closedSpan = bands.reduce(
    (sum, band) => sum + (band.to === null ? 0 : band.to - band.from + 1),
    0,
  );
  const ladder = bands.map((band) => {
    const size =
      band.to === null ? Math.max(closedSpan * OPEN_TIER_SHARE, 1) : band.to - band.from + 1;
    const done = Math.min(Math.max(locationCount - band.from + 1, 0), size);
    return { band, size, filled: done / size };
  });

  const figures = [
    { label: t("rentals"), value: String(locationCount) },
    { label: t("estimatedInvoice"), value: money(dueCents) },
    { label: t("collectedOnline"), value: money(collectedAtSourceCents) },
  ];

  const showsSquares = freeReservationsGranted > 0 && freeReservationsGranted <= MAX_FREE_SQUARES;

  return (
    <div className="space-y-xl sm:space-y-xxl">
      {portalError && (
        <Alert variant="error">
          <AlertDescription>{t("portalError")}</AlertDescription>
        </Alert>
      )}

      {/* Above the next section, so Ultra's glow falls over it instead of under it. */}
      <SettingsSection className="relative z-10">
        {/* What the store pays, large, and the month so far. */}
        <div className="min-w-0 space-y-xxl">
          {/* The rate and the ladder it comes from. */}
          <div className="space-y-xl">
            <div className="flex flex-col gap-l @xl/section:flex-row @xl/section:items-start @xl/section:justify-between">
              <div className="min-w-0 space-y-xs">
                {rateCents !== null && (
                  <p className="flex flex-wrap items-baseline gap-x-m gap-y-xs">
                    <span className="text-display-xs font-heavy tabular-nums">
                      {money(rateCents)}
                    </span>
                    <span className="text-muted-foreground text-body-m">
                      {flatRateCents !== null ? t("flatRateHint") : t("rateHint")}
                    </span>
                  </p>
                )}
                <p className="text-muted-foreground text-body-s">
                  {t("rateSubline", { date: dateLabel(nextBillingDate, false) })}
                </p>
              </div>
              <Button
                variant="outline"
                className="shrink-0"
                onClick={handleManageBilling}
                isPending={isPending}
              >
                {t("managePayment")}
              </Button>
            </div>

            {/* The graduated ladder: one segment per tier, filled by the month's rentals. */}
            {flatRateCents === null && ladder.length > 1 && (
              <div className="space-y-s">
                <div className="flex h-2.5 gap-xxs" aria-hidden>
                  {ladder.map(({ band, size, filled }) => (
                    <div
                      key={band.from}
                      className="bg-muted relative overflow-hidden corner-xs"
                      style={{ flexGrow: size, flexBasis: 0 }}
                    >
                      <div
                        className="bg-foreground absolute inset-y-0 left-0"
                        style={{ width: `${filled * 100}%` }}
                      />
                    </div>
                  ))}
                </div>
                <div className="flex gap-xxs">
                  {ladder.map(({ band, size }) => (
                    <p
                      key={band.from}
                      className={cn(
                        "text-body-s min-w-0 truncate",
                        band === currentBand
                          ? "text-foreground font-medium"
                          : "text-muted-foreground",
                      )}
                      style={{ flexGrow: size, flexBasis: 0 }}
                    >
                      {band.to === null
                        ? t("ladderBandAbove", { from: band.from, price: money(band.priceCents) })
                        : t("ladderBand", {
                            from: band.from,
                            to: band.to,
                            price: money(band.priceCents),
                          })}
                    </p>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* The month so far, under its name. */}
          <div className="space-y-m">
            <p className="text-body-m font-heavy first-letter:uppercase">
              {monthLabel(billingMonth)}
            </p>
            <dl className="flex flex-wrap gap-x-xxl gap-y-l">
              {figures.map((figure) => (
                <div key={figure.label} className="min-w-0 space-y-xxs">
                  <dt className="text-muted-foreground text-body-s">{figure.label}</dt>
                  <dd className="text-body-xl font-heavy tabular-nums">{figure.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>

        {freeReservationsRemaining > 0 && (
          <SettingsRow
            label={t("freeReservationsTitle", { count: freeReservationsRemaining })}
            description={t("freeReservationsHint")}
            control={
              showsSquares ? (
                // One square per welcome reservation, the used ones emptied.
                <div
                  aria-hidden
                  className="grid w-full max-w-56 gap-xxs"
                  style={{
                    gridTemplateColumns: `repeat(${freeReservationsGranted}, minmax(0, 1fr))`,
                  }}
                >
                  {Array.from({ length: freeReservationsGranted }, (_, index) => (
                    <span
                      key={index}
                      className={cn(
                        "h-2 corner-xs",
                        index < freeReservationsRemaining ? "bg-foreground" : "bg-muted",
                      )}
                    />
                  ))}
                </div>
              ) : undefined
            }
          />
        )}

        {/* The card as on the billing page: drawn on the left, its words, the action at the end. */}
        {!hasPaymentMethod && (
          <div className="flex flex-wrap items-center gap-x-xl gap-y-l">
            <BillingCardVisual
              kind="missing"
              onAdd={handleManageBilling}
              addLabel={t("addPaymentMethod")}
            />
            <div className="min-w-[12rem] flex-1 space-y-xxs">
              <p className="text-body-m font-medium">{t("noCardTitle")}</p>
              <p className="text-warning-ink text-body-m">{t("noCardHint")}</p>
            </div>
            <Button onClick={handleManageBilling} isPending={isPending}>
              {t("addPaymentMethod")}
            </Button>
          </div>
        )}

        {/* The plans, side by side with their own buttons; Ultra in its night card. A
            click buys the plan from here, its discount included: no second plan page. Room
            under the cards keeps Ultra's glow inside the section. */}
        {plans.length > 0 && (
          <div className="min-w-0 space-y-l pb-xl">
            <div className="flex flex-wrap items-center justify-between gap-l">
              <div className="space-y-xxs">
                <p className="text-body-m font-heavy">{t("plansTitle")}</p>
                {hasDiscount && (
                  <p className="text-success-ink text-body-s font-medium">
                    {discountDurationMonths === 0
                      ? tPlan("discount.permanent", { percent: discountPercent })
                      : tPlan("discount.limited", {
                          percent: discountPercent,
                          months: discountDurationMonths,
                        })}
                  </p>
                )}
              </div>
              <SegmentedControl
                aria-label={tPlan("billingInterval")}
                value={isYearly ? "yearly" : "monthly"}
                onValueChange={(value) => setIsYearly(value === "yearly")}
              >
                <SegmentedControlItem value="monthly">{tPlan("monthly")}</SegmentedControlItem>
                <SegmentedControlItem value="yearly">
                  {tPlan("yearly")}
                  <Badge variant="success" size="sm" className="ms-s align-middle">
                    −17 %
                  </Badge>
                </SegmentedControlItem>
              </SegmentedControl>
            </div>
            {checkoutError && (
              <Alert variant="error">
                <AlertDescription>{checkoutError}</AlertDescription>
              </Alert>
            )}
            <div className="grid gap-l @lg/section:grid-cols-2">
              {plans.map((plan) => {
                const ultra = plan.slug === "ultra";
                const amount = isYearly ? plan.yearly : plan.monthly;
                const card = cardPrice(
                  proposed,
                  plan.slug,
                  isYearly,
                  planCurrency,
                  amount,
                  discountPercent,
                );
                const specific = card.proposal;
                const label = t.rich("switchTo", {
                  name: plan.name,
                  plan: (chunks) =>
                    ultra ? (
                      <UltraMark className="h-7 px-m text-body-s">{chunks}</UltraMark>
                    ) : (
                      chunks
                    ),
                });
                const buttonClass = cn(
                  "w-full",
                  ultra && "gap-s border-transparent bg-white text-neutral-950 hover:bg-white/90",
                );
                return (
                  <div
                    key={plan.slug}
                    className={cn(
                      "relative isolate flex flex-col gap-l overflow-hidden corner-l p-xl",
                      ultra
                        ? cn(
                            ultraStyles.prisme,
                            ultraStyles.grain,
                            "[&_.text-muted-foreground]:text-white/65",
                          )
                        : "bg-card shadow-card",
                    )}
                  >
                    <div className="min-w-0">
                      <h3 className="text-body-l font-heavy">{plan.name}</h3>
                      <p className="text-muted-foreground text-body-s">
                        {tPlan.has(`plans.descriptions.${plan.slug}`)
                          ? tPlan(`plans.descriptions.${plan.slug}`)
                          : plan.description}
                      </p>
                    </div>
                    <div className="space-y-xxs">
                      {card.stale ? (
                        <p className="text-body-s">{tPlan("discount.changed")}</p>
                      ) : (
                        specific && (
                          <p className="text-body-s font-medium">
                            {specific.percentOff === 0
                              ? tPlan("discount.proposal")
                              : specific.months === null
                                ? tPlan("discount.permanent", { percent: specific.percentOff })
                                : tPlan("discount.limited", {
                                    percent: specific.percentOff,
                                    months: specific.months,
                                  })}
                          </p>
                        )
                      )}
                      <p className="flex flex-wrap items-baseline gap-x-m">
                        {card.price === null || amount === null ? (
                          <span className="text-display-xxs font-heavy">—</span>
                        ) : (
                          <>
                            {card.percent > 0 && (
                              <span className="text-muted-foreground text-body-m line-through">
                                {formatPlanPrice(amount, planCurrency, locale)}
                              </span>
                            )}
                            <span className="text-display-xxs font-heavy">
                              {formatPlanPrice(card.price, planCurrency, locale)}
                            </span>
                          </>
                        )}
                        <span className="text-muted-foreground text-body-s">
                          {tPlan("excludingTax")} / {isYearly ? tPlan("year") : tPlan("month")}
                        </span>
                      </p>
                      <p
                        className={cn(
                          "text-body-s font-medium",
                          ultra ? "text-white" : "text-foreground",
                        )}
                      >
                        {tPlan("plans.noCommission")}
                      </p>
                    </div>
                    {hasLiveSubscription ? (
                      // A live subscription changes plan in place, on the plan page.
                      <Button
                        render={
                          <Link
                            href={`/dashboard/settings/subscription?plans=1&${PLAN_UPGRADE_PARAM}=${plan.slug}`}
                          />
                        }
                        size="lg"
                        variant={ultra ? "outline" : "default"}
                        className={buttonClass}
                      >
                        {label}
                      </Button>
                    ) : (
                      <Button
                        size="lg"
                        variant={ultra ? "outline" : "default"}
                        className={buttonClass}
                        disabled={card.disabled || checkoutPlan !== null}
                        isPending={checkoutPlan === plan.slug}
                        onClick={() => void handleCheckout(plan.slug)}
                      >
                        {label}
                      </Button>
                    )}
                    <PlanCardFeatures
                      features={plan.features}
                      aiCreditsEnabled={aiCreditsEnabled}
                      ultra={ultra}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </SettingsSection>

      <SettingsSection
        title={t("invoiceHistoryTitle")}
        description={t("invoiceHistoryDescription")}
      >
        {invoices.length === 0 ? (
          <BillingEmpty
            media={<BillingStatementsDrawing />}
            title={t("noInvoicesYet")}
            description={t("noInvoicesHint")}
          />
        ) : (
          invoices.map((invoice) => (
            <SettingsRow
              key={invoice.billingMonth}
              layout="inline"
              label={<span className="capitalize">{monthLabel(invoice.billingMonth)}</span>}
              description={[
                t("invoiceLocations", { count: invoice.locationCount }),
                invoice.paidAt ? t("paidOn", { date: dateLabel(invoice.paidAt) }) : null,
              ]
                .filter(Boolean)
                .join(" · ")}
              control={
                <div className="flex shrink-0 items-center gap-l">
                  <span className="text-body-m font-medium tabular-nums">
                    {money(invoice.invoicedAmountCents, invoice.currency)}
                  </span>
                  <Badge variant={INVOICE_BADGE_VARIANT[invoice.status]}>
                    {t(INVOICE_STATUS_KEY[invoice.status])}
                  </Badge>
                </div>
              }
            />
          ))
        )}
      </SettingsSection>
    </div>
  );
}
