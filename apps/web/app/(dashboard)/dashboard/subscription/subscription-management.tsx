"use client";

import { useEffect, useId, useState } from "react";
import type { VisiblePlanTerms } from "@/lib/billing/plan-terms";
import { cardPrice, offerPrice, proposalFor } from "./util.offer-price";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { useMutation, useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import {
  AlertTriangle,
  Check,
  ChevronRight,
  CreditCard,
  ExternalLink,
  FileText,
  Gift,
  X,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Collapsible,
  CollapsiblePanel,
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogIcon,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@louez/ui";
import { Meter, MeterIndicator, MeterTrack } from "@louez/ui/components/meter";
import { SegmentedControl, SegmentedControlItem } from "@louez/ui/components/segmented-control";
import { cn } from "@louez/utils";

import { TopupModal } from "@/app/(dashboard)/dashboard/sms/topup-modal";
import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";
import ultraStyles from "@/components/dashboard/ultra/ultra-look.module.css";
import { UltraMark } from "@/components/dashboard/ultra/ultra-mark";
import { readAffiliateReferral } from "@/lib/acquisition/klibon-browser";
import {
  PAY_AS_YOU_GO_PLAN,
  formatPlanPrice,
  type Currency,
  type Plan,
  type PlanPricing,
} from "@/lib/plans.shared";

import { PlanCardFeatures } from "./plan-card-features";
import { PlanChangeSummary } from "./plan-change-summary";
import { PLAN_UPGRADE_PARAM, planButtonAction } from "./util.plan-button";
import { planErrorText } from "./util.plan-error";

import { canConfirmPlanChange, planChangePreviewView } from "./util.plan-change-preview";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { subscriptionMutations, subscriptionQueries } from "@/lib/queries/subscription.queries";

interface Subscription {
  id: string;
  planSlug: string;
  status: "active" | "cancelled" | "past_due" | "trialing";
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean | null;
  stripeSubscriptionId?: string | null;
  stripeCustomerId?: string | null;
  plan: Plan | undefined;
  billingInterval: "monthly" | "yearly" | null;
  billingCurrency: Currency | null;
  /**
   * The plan change that starts at the end of the paid period, read from Stripe's
   * schedule (getSubscriptionWithPlan); null without one, or when Stripe could not be read.
   */
  pendingPlanChange?: {
    planSlug: string;
    interval: "monthly" | "yearly";
    at: Date;
  } | null;
}

interface UsageStats {
  products: number;
  reservations: number;
  customers: number;
  collaborators: number;
  collaboratorsLimit: number | null;
  sms: number;
  smsLimit: number | null;
}

export interface SubscriptionManagementProps {
  offer?: VisiblePlanTerms | null;
  subscription: Subscription | null;
  plans: Plan[];
  /**
   * The currency the plans are sold in and their amounts (lib/billing/plan-pricing.ts): a
   * live subscription's own, or the store's when its plans have prices in it, EUR otherwise.
   */
  pricing: PlanPricing;
  /** The store's own currency, to say why the plans are sold in another one. */
  storeCurrency: string;
  canAccessBillingPortal: boolean;
  showSuccess?: boolean;
  showCanceled?: boolean;
  usage: UsageStats;
  discountPercent?: number;
  discountDurationMonths?: number;
  /** Pending billing-mode switch scheduled for period end (e.g. 'pay_as_you_go'). */
  pendingBillingMode?: string | null;
  /** True when a pay-as-you-go store is viewing this grid to pick a plan. */
  showBackToPayAsYouGo?: boolean;
  /**
   * True while the store's row holds a live Stripe subscription: the plan buttons then
   * change that subscription's plan, after a confirmation, instead of opening a Checkout.
   */
  hasLiveSubscription?: boolean;
  /**
   * For a store the billing service bills: the service's words for the offer it pays
   * as it goes (the policy's `labels.offer`), shown on the pay-as-you-go card instead
   * of Louez's own pricing; null until Louez holds a policy.
   */
  offerLabel?: string | null;
  /** The billing settings page, when the viewer may open the billing pages. */
  billingSettingsHref?: string;
  /** The platform sells AI credits: plans list the credits they include. */
  aiCreditsEnabled?: boolean;
  /** The store's SMS credits beyond the plan, and whether more can be bought here. */
  sms?: {
    prepaidBalance: number;
    canTopup: boolean;
    topupPriceCents: number | null;
    planSlug: string;
  };
}

/** A plan change waiting for the owner's confirmation, as its card showed it. */
interface PendingPlanChange {
  plan: Plan;
  interval: "monthly" | "yearly";
  currency: Currency;
  /** The card's price, discount included. */
  price: number;
}

// Helper function to apply discount to price
function applyDiscount(price: number, discountPercent: number): number {
  return Math.round(price * (1 - discountPercent / 100));
}

export function SubscriptionManagement({
  offer = null,
  subscription,
  plans,
  pricing,
  storeCurrency,
  canAccessBillingPortal,
  showSuccess,
  showCanceled,
  usage,
  discountPercent = 0,
  discountDurationMonths = 0,
  pendingBillingMode = null,
  showBackToPayAsYouGo = false,
  hasLiveSubscription = false,
  offerLabel,
  billingSettingsHref,
  aiCreditsEnabled = false,
  sms,
}: SubscriptionManagementProps) {
  const locale = useLocale();
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const proposed =
    !hasLiveSubscription && (offer?.state === "available" || offer?.state === "checkout")
      ? offer
      : null;
  const direct =
    !hasLiveSubscription && offer?.state === "active" && offer.slug === subscription?.planSlug
      ? offer
      : null;
  const accepted =
    hasLiveSubscription && offer?.state === "accepted" && offer.slug === subscription?.planSlug
      ? offer
      : null;
  const [isYearly, setIsYearly] = useState(proposed?.interval === "yearly");
  // The server chose it (pricing): Stripe cannot change a live subscription's currency.
  const { currency } = pricing;
  const formatPrice = (amount: number, priceCurrency: Currency) =>
    formatPlanPrice(amount, priceCurrency, locale);
  const storeCurrencyCode = storeCurrency.toLowerCase();
  const [showCancelModal, setShowCancelModal] = useState(false);
  // A store on a plan sees its plan first; the other plans open on « Change plan ».
  const [plansOpen, setPlansOpen] = useState(false);
  const plansPanelId = useId();
  const [showTopup, setShowTopup] = useState(false);
  const [pendingChange, setPendingChange] = useState<PendingPlanChange | null>(null);
  // Why the plan change failed, shown in its dialog, where the owner is looking.
  const [changeError, setChangeError] = useState<string | null>(null);
  const router = useRouter();
  // Stripe's preview of the change, read as its dialog opens.
  const previewQuery = useQuery(
    subscriptionQueries.planChangePreview(
      pendingChange && {
        planSlug: pendingChange.plan.slug,
        interval: pendingChange.interval,
        currency: pendingChange.currency,
      },
    ),
  );
  const changePreview = planChangePreviewView(previewQuery);
  // Stripe had ended the subscription: the preview put the store back on pay-as-you-go,
  // which the page shows.
  const previewEndedPlan = changePreview.status === "checkout";
  useEffect(() => {
    if (previewEndedPlan) router.refresh();
  }, [previewEndedPlan, router]);
  const createCheckout = useMutation(subscriptionMutations.createCheckout());
  const changePlan = useMutation(subscriptionMutations.changePlan());
  const keepCurrentPlan = useMutation(subscriptionMutations.keepCurrentPlan());
  const openCustomerPortal = useMutation(subscriptionMutations.openCustomerPortal());
  const cancelSubscription = useMutation(subscriptionMutations.cancel());
  const reactivateSubscription = useMutation(subscriptionMutations.reactivate());
  const t = useTranslations("dashboard.settings.subscription");
  const { dateFns: dateLocale } = useFormatLocale();
  const tCommon = useTranslations("common");
  const tBilling = useTranslations("dashboard.settings.billing");
  const tErrors = useTranslations("errors");

  const hasDiscount = discountPercent > 0 && !proposed && !direct && !accepted;

  /** Why an action was refused, in the owner's language. */
  const errorText = (refusal: unknown) => planErrorText(refusal, t, tErrors);

  // The return from Checkout, until the owner closes it or the page drops its query.
  const [returnDismissed, setReturnDismissed] = useState(false);
  const dismissButton = (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={tCommon("close")}
      onClick={() => setReturnDismissed(true)}
    >
      <X />
    </Button>
  );
  const longDate = (date: Date) => format(date, "dd MMMM yyyy", { locale: dateLocale });

  useEffect(() => {
    if (showSuccess || showCanceled) {
      const timeout = setTimeout(() => {
        router.replace("/dashboard/settings/subscription");
      }, 5000);
      return () => clearTimeout(timeout);
    }
  }, [showSuccess, showCanceled, router]);

  const handleSubscribe = async (planSlug: string) => {
    setLoading(planSlug);
    setError(null);
    try {
      const { url } = await createCheckout.mutateAsync({
        planSlug,
        interval: isYearly ? "yearly" : "monthly",
        offerVersion: proposalFor(proposed, planSlug, isYearly)?.version,
        affiliateReferral: readAffiliateReferral(),
      });

      if (url) window.location.href = url;
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(null);
    }
  };

  const closeChangeDialog = () => {
    setPendingChange(null);
    setChangeError(null);
  };

  // A refused change, such as a declined card, keeps the dialog open with its reason. The
  // page refreshes behind it, in case Stripe could not take back what the change undid.
  const handleChangePlan = async () => {
    if (!pendingChange) return;
    setLoading(pendingChange.plan.slug);
    setError(null);
    setChangeError(null);
    try {
      // On pay-as-you-go again, the change opens the plan's Checkout: it carries the code.
      const result = await changePlan.mutateAsync({
        planSlug: pendingChange.plan.slug,
        interval: pendingChange.interval,
        currency: pendingChange.currency,
        affiliateReferral: readAffiliateReferral(),
      });
      if ("url" in result && result.url) {
        // Stripe had ended the subscription: the plan is bought through Checkout.
        closeChangeDialog();
        window.location.href = result.url;
      } else {
        closeChangeDialog();
        router.refresh();
      }
    } catch (err) {
      setChangeError(errorText(err));
      router.refresh();
    } finally {
      setLoading(null);
    }
  };

  const handleOpenPortal = async () => {
    setLoading("portal");
    setError(null);
    try {
      const { url } = await openCustomerPortal.mutateAsync({});
      if (url) window.location.href = url;
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(null);
    }
  };

  const handleCancelConfirm = async () => {
    setLoading("cancel");
    setError(null);
    try {
      await cancelSubscription.mutateAsync({});
      setShowCancelModal(false);
      router.refresh();
    } catch (err) {
      setShowCancelModal(false);
      setError(errorText(err));
    } finally {
      setLoading(null);
    }
  };

  const handleKeepCurrentPlan = async () => {
    setLoading("keep");
    setError(null);
    try {
      await keepCurrentPlan.mutateAsync({});
    } catch (err) {
      setError(errorText(err));
    } finally {
      // On an error too: the page shows the plan as it is, such as one that has started.
      router.refresh();
      setLoading(null);
    }
  };

  const handleReactivate = async () => {
    setLoading("reactivate");
    setError(null);
    try {
      await reactivateSubscription.mutateAsync({});
      router.refresh();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(null);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "active":
        return <Badge variant="success">{t("status.active")}</Badge>;
      case "trialing":
        return <Badge variant="progress">{t("status.trialing")}</Badge>;
      case "past_due":
        return <Badge variant="failed">{t("status.pastDue")}</Badge>;
      case "cancelled":
        return <Badge variant="expired">{t("status.cancelled")}</Badge>;
      default:
        return <Badge variant="expired">{status}</Badge>;
    }
  };

  /** The plan's amount in the selected interval, or null when it has none in the currency. */
  const getPrice = (plan: Plan, yearly = isYearly): number | null => {
    if (plan.price === 0) return 0;
    const amounts = pricing.amounts[plan.slug];
    if (!amounts) return null;
    return yearly ? amounts.yearly : amounts.monthly;
  };

  const isCurrentPlan = (plan: Plan) => {
    return currentPlanSlug === plan.slug;
  };

  // A plan sells in the currency when it has an amount in it; the interval may change
  // on the same plan.
  const canChangePlan = (plan: Plan) => plan.price > 0 && getPrice(plan) !== null;

  // Sent by a limit banner (`?upgrade=ultra`): the plans unfold and, on a live
  // subscription, the plan's confirmation opens with Stripe's preview, in the store's
  // current interval. Without one, Checkout waits for the owner's click on the card.
  // Read once, then dropped from the URL so a refresh does not open it again.
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const upgradeSlug = searchParams.get(PLAN_UPGRADE_PARAM);
  useEffect(() => {
    if (!upgradeSlug) return;
    const plan = plans.find((candidate) => candidate.slug === upgradeSlug);
    const params = new URLSearchParams(searchParams);
    params.delete(PLAN_UPGRADE_PARAM);
    router.replace(params.size ? `${pathname}?${params}` : pathname, { scroll: false });
    if (!plan) return;
    const yearly =
      proposed?.slug === plan.slug
        ? proposed.interval === "yearly"
        : subscription?.billingInterval === "yearly";
    setIsYearly(yearly);
    setPlansOpen(true);
    const price = getPrice(plan, yearly);
    const action = planButtonAction({
      isFree: plan.price === 0,
      isAvailable: canChangePlan(plan),
      isExactCurrentPlan: isCurrentPlan(plan),
      hasLiveSubscription,
    });
    if (action === "change" && price !== null) {
      setPendingChange({
        plan,
        interval: yearly ? "yearly" : "monthly",
        currency,
        price: hasDiscount ? applyDiscount(price, discountPercent) : price,
      });
    }
    // Once, for the URL the page opened on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [upgradeSlug]);

  const planDescription = (plan: Plan): string => {
    const key = `plans.descriptions.${plan.slug}`;
    return t.has(key) ? t(key) : plan.description;
  };

  // Get the current plan info. `plans` lists only the plans to buy, so a store on
  // pay-as-you-go, or with no row, falls back to the pay-as-you-go pseudo-plan.
  const currentPlanSlug = subscription?.planSlug || "pay_as_you_go";
  const currentPlan =
    subscription?.plan ||
    plans.find((p) => p.slug === currentPlanSlug) ||
    (currentPlanSlug === "pay_as_you_go" ? PAY_AS_YOU_GO_PLAN : plans[0]);
  const showsOfferLabel = offerLabel !== undefined && currentPlan?.price === 0;
  const billedOffer =
    accepted &&
    accepted.interval === subscription?.billingInterval &&
    accepted.quote?.currency === currency.toUpperCase()
      ? accepted
      : null;
  const hasPaidSubscription = subscription?.stripeSubscriptionId && currentPlan?.price !== 0;
  // Why the plans are not sold in the store's currency: its live subscription's, or the
  // fallback while the store's currency has no plan prices.
  const currencyNote =
    currency === storeCurrencyCode
      ? null
      : hasLiveSubscription && subscription?.billingCurrency === currency
        ? t("currencyNote.subscription", { currency: currency.toUpperCase() })
        : t("currencyNote.fallback", {
            currency: currency.toUpperCase(),
            storeCurrency: storeCurrency.toUpperCase(),
          });
  const currentPlanPrice = currentPlan
    ? getPrice(currentPlan, subscription?.billingInterval === "yearly")
    : 0;
  const pendingPlanChange = subscription?.pendingPlanChange ?? null;
  const pendingPlanName = pendingPlanChange
    ? (plans.find((p) => p.slug === pendingPlanChange.planSlug)?.name ?? pendingPlanChange.planSlug)
    : null;

  /** A usage figure: what is used, of what the plan allows, and a meter when it has a limit. */
  const usageFigures = [
    {
      label: t("usage.products"),
      used: usage.products,
      limit: currentPlan?.features.maxProducts ?? null,
    },
    {
      label: t("usage.reservations"),
      used: usage.reservations,
      limit: currentPlan?.features.maxReservationsPerMonth ?? null,
    },
    { label: t("usage.collaborators"), used: usage.collaborators, limit: usage.collaboratorsLimit },
    { label: t("usage.sms"), used: usage.sms, limit: usage.smsLimit },
  ];
  const canSwitchToPayAsYouGo =
    !direct &&
    !showBackToPayAsYouGo &&
    currentPlan?.price !== 0 &&
    pendingBillingMode !== "pay_as_you_go";

  const plansSection = (
    <section className="border-border space-y-xl border-t pt-xl sm:pt-xxl">
      <div className="flex flex-col gap-l sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-xs">
          <h2 className="text-display-xxs font-heavy">
            {hasPaidSubscription ? t("changePlan") : t("noSubscription.title")}
          </h2>
          <p className="text-muted-foreground text-body-m">
            {hasPaidSubscription ? t("changePlanDescription") : t("noSubscription.description")}
          </p>
          {currencyNote && <p className="text-muted-foreground text-body-s">{currencyNote}</p>}
        </div>
        <SegmentedControl
          aria-label={t("billingInterval")}
          value={isYearly ? "yearly" : "monthly"}
          onValueChange={(value) => setIsYearly(value === "yearly")}
          className="shrink-0 self-start sm:self-auto"
        >
          <SegmentedControlItem value="monthly">{t("monthly")}</SegmentedControlItem>
          <SegmentedControlItem value="yearly">
            {t("yearly")}
            <Badge variant="success" size="sm" className="ms-s align-middle">
              −17 %
            </Badge>
          </SegmentedControlItem>
        </SegmentedControl>
      </div>

      {hasDiscount && (
        <Alert variant="success">
          <Gift />
          <AlertTitle>
            {discountDurationMonths === 0
              ? t("discount.permanent", { percent: discountPercent })
              : t("discount.limited", {
                  percent: discountPercent,
                  months: discountDurationMonths,
                })}
          </AlertTitle>
        </Alert>
      )}

      <div className="grid gap-l md:grid-cols-2">
        {plans.map((plan) => {
          // Null: no amount in this currency, and the plan is not available.
          const originalPrice = getPrice(plan);
          const card = cardPrice(
            proposed,
            plan.slug,
            isYearly,
            currency,
            originalPrice,
            hasDiscount || proposed ? discountPercent : 0,
          );
          const specific = card.proposal;
          const isFree = plan.price === 0;
          const isAvailable = canChangePlan(plan) && !card.disabled;
          const isCurrent = isCurrentPlan(plan);

          // Check if user is on this exact plan + billing interval
          const currentBillingInterval = subscription?.billingInterval;
          const selectedInterval = isYearly ? "yearly" : "monthly";
          const isExactCurrentPlan = isCurrent && currentBillingInterval === selectedInterval;
          const action = planButtonAction({
            isFree,
            isAvailable,
            isExactCurrentPlan,
            hasLiveSubscription,
          });

          const getButtonLabel = () => {
            if (loading === plan.slug) return t("processing");
            if (isFree) return t("freePlan");
            if (!isAvailable) return t("notAvailable");
            if (isExactCurrentPlan) return t("currentPlanBadge");
            if (isCurrent) {
              // Current plan but different billing cycle
              return isYearly ? t("switchToYearly") : t("switchToMonthly");
            }
            return t("selectPlan");
          };
          // The top plan on a night card crossed by a beam of light (ultra-look.module.css).
          const ultra = plan.slug === "ultra";

          return (
            <div
              key={plan.slug}
              className={cn(
                "relative isolate flex flex-col gap-l overflow-hidden corner-l p-xl shadow-card",
                ultra
                  ? cn(
                      ultraStyles.prisme,
                      ultraStyles.grain,
                      "[&_.text-muted-foreground]:text-white/65",
                    )
                  : "bg-card",
                isCurrent && !ultra && "ring-foreground ring-1",
              )}
            >
              <div className="flex items-start justify-between gap-m">
                <div className="min-w-0">
                  <h3 className="text-body-l font-heavy">{plan.name}</h3>
                  <p className="text-muted-foreground text-body-s">{planDescription(plan)}</p>
                </div>
                {isCurrent ? (
                  <Badge variant={ultra ? "overlay" : "secondary"} className="corner-full px-m">
                    {t("currentPlanBadge")}
                  </Badge>
                ) : plan.isPopular ? (
                  <Badge>{t("popular")}</Badge>
                ) : (
                  ultra && (
                    <Badge
                      variant="overlay"
                      className="corner-full bg-white/12 px-m text-white shadow-none ring-1 ring-white/20 ring-inset"
                    >
                      {t("plans.ultraTagline")}
                    </Badge>
                  )
                )}
              </div>

              <div className="space-y-xxs">
                {card.stale ? (
                  <p className="text-body-s text-muted-foreground">{t("discount.changed")}</p>
                ) : (
                  specific && (
                    <>
                      <Badge variant="success">{t("discount.proposal")}</Badge>
                      {specific.percentOff > 0 && (
                        <p className="text-body-s">
                          {specific.months === null
                            ? t("discount.permanent", { percent: specific.percentOff })
                            : t("discount.limited", {
                                percent: specific.percentOff,
                                months: specific.months,
                              })}
                        </p>
                      )}
                    </>
                  )
                )}
                {card.price === null || originalPrice === null ? (
                  <span className="text-muted-foreground text-display-xxs font-heavy">—</span>
                ) : (
                  <div className="flex flex-wrap items-baseline gap-x-m">
                    {card.percent > 0 && !isFree && (
                      <span className="text-muted-foreground text-body-m line-through">
                        {formatPrice(originalPrice, currency)}
                      </span>
                    )}
                    <span className="text-display-xxs font-heavy">
                      {formatPrice(card.price, currency)}
                    </span>
                    {!isFree && (
                      <span className="text-muted-foreground text-body-s">
                        {t("excludingTax")} / {isYearly ? t("year") : t("month")}
                      </span>
                    )}
                  </div>
                )}
                {!isFree && (
                  <p
                    className={cn(
                      "text-body-s font-medium",
                      ultra ? "text-white" : "text-foreground",
                    )}
                  >
                    {t("plans.noCommission")}
                  </p>
                )}
              </div>

              <Button
                className={cn(
                  "w-full",
                  ultra && "border-transparent bg-white text-neutral-950 hover:bg-white/90",
                )}
                variant={!isCurrent && plan.isPopular ? "default" : "outline"}
                size="lg"
                onClick={() => {
                  if (action === "change") {
                    setPendingChange({
                      plan,
                      interval: selectedInterval,
                      currency,
                      price: card.price ?? 0,
                    });
                  } else {
                    void handleSubscribe(plan.slug);
                  }
                }}
                disabled={loading !== null || action === "none"}
              >
                {getButtonLabel()}
              </Button>

              <PlanCardFeatures
                features={plan.features}
                aiCreditsEnabled={aiCreditsEnabled}
                ultra={ultra}
              />
            </div>
          );
        })}
      </div>

      <p className="text-muted-foreground text-body-s">{t("pricesExcludingTax")}</p>
    </section>
  );

  return (
    <div className="space-y-xl sm:space-y-xxl">
      {/* Pay-as-you-go store here only to pick a subscription plan. */}
      {showBackToPayAsYouGo && (
        <Link
          href="/dashboard/settings/subscription"
          className="text-muted-foreground hover:text-foreground inline-flex items-center gap-xs text-body-m"
        >
          <ChevronRight className="size-4 rotate-180" />
          {t("payAsYouGo.backToUsage")}
        </Link>
      )}

      {/* Alerts: what happened or will happen, in a sentence, and what to do about it. */}
      {error && (
        <Alert variant="error">
          <AlertTitle>{tCommon("error")}</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {showSuccess && !returnDismissed && (
        <Alert variant="success">
          <AlertTitle>{t("alerts.successTitle")}</AlertTitle>
          <AlertDescription>{t("alerts.successDescription")}</AlertDescription>
          <AlertAction>{dismissButton}</AlertAction>
        </Alert>
      )}

      {showCanceled && !returnDismissed && (
        <Alert variant="neutral">
          <AlertTitle>{t("alerts.canceledTitle")}</AlertTitle>
          <AlertDescription>{t("alerts.canceledDescription")}</AlertDescription>
          <AlertAction>{dismissButton}</AlertAction>
        </Alert>
      )}

      {subscription?.status === "past_due" && (
        <Alert variant="error">
          <AlertTitle>{t("alerts.pastDueTitle")}</AlertTitle>
          <AlertDescription>
            {t("alerts.pastDueConsequence", { plan: currentPlan?.name ?? "" })}
          </AlertDescription>
          <AlertAction>
            <Button
              size="sm"
              className="corner-full!"
              onClick={handleOpenPortal}
              disabled={loading !== null}
            >
              {t("updatePayment")}
            </Button>
          </AlertAction>
        </Alert>
      )}

      {subscription?.cancelAtPeriodEnd && subscription.currentPeriodEnd && (
        <Alert variant={pendingBillingMode === "pay_as_you_go" ? "info" : "warning"}>
          <AlertTitle>
            {pendingBillingMode === "pay_as_you_go"
              ? t("payAsYouGo.switchingAt", { date: longDate(subscription.currentPeriodEnd) })
              : t("alerts.cancellingAt", { date: longDate(subscription.currentPeriodEnd) })}
          </AlertTitle>
          <AlertDescription>
            {pendingBillingMode === "pay_as_you_go"
              ? t("alerts.switchingDescription", { plan: currentPlan?.name ?? "" })
              : t("alerts.cancellingDescription", { plan: currentPlan?.name ?? "" })}
          </AlertDescription>
          <AlertAction>
            <Button
              size="sm"
              variant="outline"
              className="corner-full!"
              onClick={handleReactivate}
              disabled={loading !== null}
            >
              {pendingBillingMode === "pay_as_you_go"
                ? t("payAsYouGo.cancelSwitch")
                : t("reactivate")}
            </Button>
          </AlertAction>
        </Alert>
      )}

      {/* A plan change that would have left a credit starts at the end of the paid
          period; until then the store keeps its plan, and may keep it for good. */}
      {pendingPlanChange && pendingPlanName && (
        <Alert variant="info">
          <AlertTitle>
            {t("pendingPlanChange", {
              currentPlan: currentPlan?.name ?? "",
              date: longDate(pendingPlanChange.at),
              newPlan: pendingPlanName,
              interval: pendingPlanChange.interval,
            })}
          </AlertTitle>
          <AlertAction>
            <Button
              size="sm"
              variant="outline"
              className="corner-full!"
              onClick={handleKeepCurrentPlan}
              disabled={loading !== null}
            >
              {t("keepCurrentPlan", { plan: currentPlan?.name ?? "" })}
            </Button>
          </AlertAction>
        </Alert>
      )}

      {/* The plan the store is on: what it costs, when it bills, what it uses. */}
      <SettingsSection>
        <div className="min-w-0 space-y-xl">
          <div className="flex flex-col gap-l @xl/section:flex-row @xl/section:items-start @xl/section:justify-between">
            <div className="min-w-0 space-y-xs">
              <p className="text-muted-foreground text-body-s font-medium">
                {t("currentPlan.title")}
              </p>
              <div
                className={cn(
                  "flex flex-wrap gap-x-m gap-y-xs",
                  currentPlan?.slug === "ultra" ? "items-center" : "items-baseline",
                )}
              >
                {/* The top plan names itself as in the menu (UltraMark). */}
                <h2 className="text-display-xxs font-heavy">
                  {currentPlan?.slug === "ultra" ? (
                    <UltraMark size="lg">{currentPlan.name}</UltraMark>
                  ) : (
                    currentPlan?.name || "Pay as you go"
                  )}
                </h2>
                {/* What the plan costs: the price in the billing currency and interval, the
                    billing service's offer for a store it bills, nothing more to say for an
                    old pay-as-you-go store (its name says it). */}
                {direct ? (
                  <Badge variant="success">{t("extraFeatures.title")}</Badge>
                ) : currentPlan?.price !== 0 ? (
                  <span className="text-muted-foreground text-body-l">
                    <span>
                      {currentPlanPrice === null
                        ? "—"
                        : formatPrice(
                            billedOffer ? offerPrice(billedOffer) : currentPlanPrice,
                            currency,
                          )}
                    </span>{" "}
                    / {subscription?.billingInterval === "yearly" ? t("year") : t("month")}
                  </span>
                ) : (
                  showsOfferLabel && (
                    <span className="text-muted-foreground text-body-l">
                      {offerLabel ?? t("currentPlan.offerPending")}
                    </span>
                  )
                )}
                {hasPaidSubscription &&
                  subscription?.status &&
                  subscription.status !== "active" &&
                  getStatusBadge(subscription.status)}
              </div>
              {direct?.endsAt && (
                <p className="text-muted-foreground text-body-s">
                  {t("discount.returnToUsage", { date: longDate(new Date(direct.endsAt)) })}
                </p>
              )}
              {billedOffer?.endsAt && (
                <p className="text-muted-foreground text-body-s">
                  {t("discount.regularPrice", { date: longDate(new Date(billedOffer.endsAt)) })}
                </p>
              )}
              {hasPaidSubscription && subscription?.currentPeriodEnd && (
                <p className="text-muted-foreground text-body-s">
                  {t("currentPlan.nextBilling", {
                    date: format(subscription.currentPeriodEnd, "dd MMMM yyyy", {
                      locale: dateLocale,
                    }),
                  })}
                </p>
              )}
            </div>

            <div className="flex shrink-0 flex-wrap gap-m">
              {canAccessBillingPortal && (
                <Button
                  variant="outline"
                  onClick={handleOpenPortal}
                  disabled={loading === "portal"}
                >
                  <FileText />
                  {t("billingPortal.openPortal")}
                  <ExternalLink className="size-3" />
                </Button>
              )}
              {billingSettingsHref && (
                <Button variant="outline" render={<Link href={billingSettingsHref} />}>
                  <CreditCard />
                  {tBilling("manage")}
                </Button>
              )}
              {hasPaidSubscription && (
                <Button
                  onClick={() => setPlansOpen((open) => !open)}
                  aria-expanded={plansOpen}
                  aria-controls={plansPanelId}
                >
                  {t("changePlan")}
                </Button>
              )}
            </div>
          </div>

          {/* Usage: four across only when the card is wide enough for each label in full. */}
          <dl className="grid grid-cols-2 gap-x-xl gap-y-l @2xl/section:grid-cols-4">
            {usageFigures.map((figure) => {
              // Amber from 80 % of the limit, red once it is reached.
              const tone =
                figure.limit === null || figure.limit <= 0
                  ? "default"
                  : figure.used >= figure.limit
                    ? "error"
                    : figure.used >= figure.limit * 0.8
                      ? "warning"
                      : "default";
              return (
                <div key={figure.label} className="min-w-0 space-y-xs">
                  <dt className="text-muted-foreground truncate text-body-s">{figure.label}</dt>
                  <dd className="space-y-xs">
                    <p className="text-body-m tabular-nums">
                      <span
                        className={cn(
                          "font-heavy",
                          tone === "error" && "text-destructive-ink",
                          tone === "warning" && "text-warning-ink",
                        )}
                      >
                        {figure.used}
                      </span>
                      <span className="text-muted-foreground">
                        {" "}
                        / {figure.limit ?? t("usage.unlimited")}
                      </span>
                    </p>
                    {figure.limit !== null && figure.limit > 0 && (
                      <Meter
                        aria-label={figure.label}
                        min={0}
                        max={figure.limit}
                        value={Math.min(figure.used, figure.limit)}
                        size="sm"
                        tone={tone}
                      >
                        <MeterTrack>
                          <MeterIndicator className="corner-full" />
                        </MeterTrack>
                      </Meter>
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
        </div>
      </SettingsSection>

      {/* What comes with the plan, set here rather than on pages of their own. */}
      <SettingsSection>
        <SettingsRow
          layout="inline"
          label={t("smsRow.title")}
          description={[
            usage.smsLimit === null
              ? t("smsRow.unlimited")
              : t("smsRow.included", { count: usage.smsLimit }),
            sms ? t("smsRow.prepaid", { count: sms.prepaidBalance }) : null,
          ]
            .filter(Boolean)
            .join(" · ")}
          control={
            <div className="flex flex-wrap justify-end gap-m">
              <Button variant="ghost" render={<Link href="/dashboard/sms" />}>
                {t("smsRow.history")}
              </Button>
              {sms?.canTopup && (
                <Button variant="outline" onClick={() => setShowTopup(true)}>
                  {t("smsRow.topUp")}
                </Button>
              )}
            </div>
          }
        />
        {/* Owner-autonomous switch to pay-as-you-go: the tariffs first. */}
        {canSwitchToPayAsYouGo && (
          <SettingsRow
            layout="inline"
            label={t("payAsYouGo.title")}
            description={t("paygRow.description")}
            control={
              <Button
                variant="outline"
                render={<Link href="/dashboard/settings/subscription?payg=1" />}
              >
                {t("payAsYouGo.switchCta")}
              </Button>
            }
          />
        )}
      </SettingsSection>

      {/* The plans: on the page for a store with no paid plan; for one on a plan, they
          unfold under « Change plan » (kept in the page, folded). */}
      {direct ? null : hasPaidSubscription ? (
        <Collapsible open={plansOpen} onOpenChange={setPlansOpen}>
          {/* The panel hides what overflows while it unfolds: a margin of room, given back
              by padding, keeps the cards' edges and shadows inside it. */}
          <CollapsiblePanel id={plansPanelId} keepMounted className="-mx-l -mb-xxl px-l pb-xxl">
            {plansSection}
          </CollapsiblePanel>
        </Collapsible>
      ) : (
        plansSection
      )}

      {hasPaidSubscription && !subscription?.cancelAtPeriodEnd && (
        <div className="flex justify-end">
          {/* Its label on the page's right edge, like the buttons above it. */}
          <Button
            variant="destructive-ghost"
            className="-me-l in-[.theme-lagon]:-me-xl"
            onClick={() => setShowCancelModal(true)}
            disabled={loading === "cancel"}
          >
            {t("cancelSubscription")}
          </Button>
        </div>
      )}

      {sms?.canTopup && (
        <TopupModal
          open={showTopup}
          onOpenChange={setShowTopup}
          priceCents={sms.topupPriceCents ?? 0}
          planSlug={sms.planSlug}
        />
      )}

      {/* Plan change on the live subscription: confirmed first, with the plan's price and
          what Stripe says the change does, once it has said it. */}
      <Dialog
        open={pendingChange !== null}
        onOpenChange={(open) => {
          if (!open && loading === null) closeChangeDialog();
        }}
      >
        <DialogPopup className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("changePlan")}</DialogTitle>
          </DialogHeader>
          <DialogPanel>
            {pendingChange && (
              <PlanChangeSummary
                currentPlanName={currentPlan?.name}
                newPlanName={pendingChange.plan.name}
                newPlanPrice={formatPrice(pendingChange.price, pendingChange.currency)}
                interval={pendingChange.interval}
                preview={changePreview}
                error={
                  changePreview.status === "error" ? errorText(changePreview.error) : changeError
                }
              />
            )}
          </DialogPanel>
          <DialogFooter>
            <Button
              data-dismiss
              variant="ghost"
              onClick={closeChangeDialog}
              disabled={loading !== null}
            >
              {tCommon("cancel")}
            </Button>
            <Button
              onClick={handleChangePlan}
              disabled={loading !== null || !canConfirmPlanChange(changePreview)}
            >
              {loading !== null ? t("processing") : tCommon("confirm")}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      {/* Cancel Subscription Modal */}
      {/* Like the plan change: the dialog stays until the cancellation has answered. */}
      <Dialog
        open={showCancelModal}
        onOpenChange={(open) => {
          if (!open && loading === "cancel") return;
          setShowCancelModal(open);
        }}
      >
        <DialogPopup className="sm:max-w-md">
          <DialogHeader>
            <DialogIcon tone="destructive">
              <AlertTriangle />
            </DialogIcon>
            <DialogTitle>{t("cancelModal.title")}</DialogTitle>
            <DialogDescription>{t("cancelModal.description")}</DialogDescription>
          </DialogHeader>

          <DialogPanel>
            <ul className="space-y-m py-l text-body-m">
              {[t("cancelModal.limit1"), t("cancelModal.limit2"), t("cancelModal.limit3")].map(
                (line) => (
                  <li key={line} className="flex items-start gap-m">
                    <Check aria-hidden className="text-muted-foreground mt-xxs size-4 shrink-0" />
                    {line}
                  </li>
                ),
              )}
            </ul>

            {subscription?.currentPeriodEnd && (
              <div className="bg-muted text-muted-foreground corner-m p-l text-center text-body-m">
                {t("cancelModal.keepAccess", {
                  date: format(subscription.currentPeriodEnd, "dd MMMM yyyy", {
                    locale: dateLocale,
                  }),
                })}
              </div>
            )}
          </DialogPanel>

          <DialogFooter variant="stacked">
            <Button
              variant="ghost"
              size="lg"
              onClick={() => setShowCancelModal(false)}
              disabled={loading === "cancel"}
            >
              {t("cancelModal.cancel")}
            </Button>
            <Button
              variant="destructive"
              size="xl"
              onClick={handleCancelConfirm}
              isPending={loading === "cancel"}
            >
              {t("cancelModal.confirm")}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </div>
  );
}
