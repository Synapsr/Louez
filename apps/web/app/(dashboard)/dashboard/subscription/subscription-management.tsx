'use client';

import { CheckSolidIcon, SparklesSolidIcon } from '@louez/ui/icons'

import { useEffect, useState } from 'react'

import { useQuery } from '@tanstack/react-query'

import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { format } from 'date-fns';

import {
  AlertCircle,
  AlertTriangle,
  Calendar,
  CalendarDays,
  Check,
  CheckCircle,
  ChevronRight,
  CreditCard,
  Crown,
  ExternalLink,
  FileText,
  Gift,
  MessageSquare,
  Package,
  Sparkles,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';

import { Button } from '@louez/ui';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@louez/ui';
import { Badge } from '@louez/ui';
import { Alert, AlertDescription, AlertTitle } from '@louez/ui';
import { Switch } from '@louez/ui';
import { Label } from '@louez/ui';
import { Separator } from '@louez/ui';
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogIcon,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from '@louez/ui';
import { cn } from '@louez/utils';

import { readAffiliateReferral } from '@/lib/acquisition/klibon-browser';
import { chatAccessOf } from '@/components/dashboard/ai-chat/util.chat-access'
import {
  PAY_AS_YOU_GO_PLAN,
  formatPlanPrice,
  type Currency,
  type Plan,
  type PlanPricing,
} from '@/lib/plans.shared';

import {
  cancelSubscription,
  changeSubscriptionPlan,
  createCheckoutSession,
  keepCurrentPlan,
  openCustomerPortal,
  reactivateSubscription,
} from './actions';
import { PlanChangeSummary } from './plan-change-summary';
import { planButtonAction } from './util.plan-button';
import { canConfirmPlanChange, planChangePreviewView } from './util.plan-change-preview';
import { useFormatLocale } from '@/hooks/use-format-locale';
import { subscriptionQueries } from '@/lib/queries/subscription.queries';
import { PlanFillIcon } from "@louez/ui/icons/fill";

interface Subscription {
  id: string;
  planSlug: string;
  status: 'active' | 'cancelled' | 'past_due' | 'trialing';
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean | null;
  stripeSubscriptionId?: string | null;
  stripeCustomerId?: string | null;
  plan: Plan | undefined;
  billingInterval: 'monthly' | 'yearly' | null;
  billingCurrency: Currency | null;
  /**
   * The plan change that starts at the end of the paid period, read from Stripe's
   * schedule (getSubscriptionWithPlan); null without one, or when Stripe could not be read.
   */
  pendingPlanChange?: {
    planSlug: string;
    interval: 'monthly' | 'yearly';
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
}

/** A plan change waiting for the owner's confirmation, as its card showed it. */
interface PendingPlanChange {
  plan: Plan;
  interval: 'monthly' | 'yearly';
  currency: Currency;
  /** The card's price, discount included. */
  price: number;
}

// Helper function to apply discount to price
function applyDiscount(price: number, discountPercent: number): number {
  return Math.round(price * (1 - discountPercent / 100));
}

export function SubscriptionManagement({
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
}: SubscriptionManagementProps) {
  const locale = useLocale();
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isYearly, setIsYearly] = useState(false);
  // The server chose it (pricing): Stripe cannot change a live subscription's currency.
  const { currency } = pricing;
  const formatPrice = (amount: number, priceCurrency: Currency) =>
    formatPlanPrice(amount, priceCurrency, locale);
  const storeCurrencyCode = storeCurrency.toLowerCase();
  const [showCancelModal, setShowCancelModal] = useState(false);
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
  const t = useTranslations('dashboard.settings.subscription');
  const { dateFns: dateLocale } = useFormatLocale();
  const tCommon = useTranslations('common');
  const tBilling = useTranslations('dashboard.settings.billing');
  const tErrors = useTranslations('errors');

  const hasDiscount = discountPercent > 0;

  /** An action's `errors.*` key in the owner's language, the generic error otherwise. */
  const errorText = (key: string) => {
    const name = key.replace(/^errors\./, '');
    return tErrors.has(name) ? tErrors(name) : tErrors('generic');
  };

  useEffect(() => {
    if (showSuccess || showCanceled) {
      const timeout = setTimeout(() => {
        router.replace('/dashboard/settings/subscription');
      }, 5000);
      return () => clearTimeout(timeout);
    }
  }, [showSuccess, showCanceled, router]);

  const handleSubscribe = async (planSlug: string) => {
    setLoading(planSlug);
    setError(null);
    try {
      const result = await createCheckoutSession({
        planSlug,
        interval: isYearly ? 'yearly' : 'monthly',
        affiliateReferral: readAffiliateReferral(),
      });

      if (result.url) {
        window.location.href = result.url;
      } else if ('error' in result) {
        setError(result.error);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'errors.generic');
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
      const result = await changeSubscriptionPlan(
        {
          planSlug: pendingChange.plan.slug,
          interval: pendingChange.interval,
          currency: pendingChange.currency,
        },
        readAffiliateReferral(),
      );
      if ('error' in result) {
        setChangeError(result.error);
        router.refresh();
      } else if ('url' in result && result.url) {
        // Stripe had ended the subscription: the plan is bought through Checkout.
        closeChangeDialog();
        window.location.href = result.url;
      } else {
        closeChangeDialog();
        router.refresh();
      }
    } catch {
      setChangeError('errors.generic');
    } finally {
      setLoading(null);
    }
  };

  const handleOpenPortal = async () => {
    setLoading('portal');
    setError(null);
    try {
      const result = await openCustomerPortal();
      if (result.url) {
        window.location.href = result.url;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'errors.generic');
    } finally {
      setLoading(null);
    }
  };

  const handleCancelClick = () => {
    setShowCancelModal(true);
  };

  const handleCancelConfirm = async () => {
    setLoading('cancel');
    setError(null);
    try {
      await cancelSubscription();
      setShowCancelModal(false);
      router.refresh();
    } catch (err) {
      setShowCancelModal(false);
      setError(err instanceof Error ? err.message : 'errors.generic');
    } finally {
      setLoading(null);
    }
  };

  const handleKeepCurrentPlan = async () => {
    setLoading('keep');
    setError(null);
    try {
      const result = await keepCurrentPlan();
      if ('error' in result) setError(result.error);
      // On an error too: the page shows the plan as it is, such as one that has started.
      router.refresh();
    } catch {
      setError('errors.generic');
    } finally {
      setLoading(null);
    }
  };

  const handleReactivate = async () => {
    setLoading('reactivate');
    setError(null);
    try {
      await reactivateSubscription();
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'errors.generic');
    } finally {
      setLoading(null);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'active':
        return <Badge variant="success">{t('status.active')}</Badge>
      case 'trialing':
        return <Badge variant="progress">{t('status.trialing')}</Badge>
      case 'past_due':
        return <Badge variant="failed">{t('status.pastDue')}</Badge>
      case 'cancelled':
        return <Badge variant="expired">{t('status.cancelled')}</Badge>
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

  // Get key limits to display prominently
  const getKeyLimits = (plan: Plan): string[] => {
    const features = plan.features;
    const list: string[] = [];

    if (features.maxProducts === null) {
      list.push(t('plans.features.unlimitedProducts'));
    } else {
      list.push(
        t('plans.features.maxProducts', { count: features.maxProducts }),
      );
    }

    if (features.maxReservationsPerMonth === null) {
      list.push(t('plans.features.unlimitedReservations'));
    } else {
      list.push(
        t('plans.features.maxReservations', {
          count: features.maxReservationsPerMonth,
        }),
      );
    }

    if (features.maxCustomers === null) {
      list.push(t('plans.features.unlimitedCustomers'));
    } else {
      list.push(
        t('plans.features.maxCustomers', { count: features.maxCustomers }),
      );
    }

    if (features.maxCollaborators !== null && features.maxCollaborators > 0) {
      list.push(
        t('plans.features.collaborators', { count: features.maxCollaborators }),
      );
    }

    // Add SMS limit
    if (features.maxSmsPerMonth !== null && features.maxSmsPerMonth > 0) {
      list.push(
        t('plans.features.smsPerMonth', { count: features.maxSmsPerMonth }),
      );
    }

    // AI credits included every month, where the platform sells credits.
    if (aiCreditsEnabled && features.aiCreditsPerMonth) {
      list.push(
        t('plans.features.aiCreditsPerMonth', {
          count: features.aiCreditsPerMonth,
        }),
      );
    }

    return list;
  };

  // Get included extras (features that are true for this plan)
  const getIncludedExtras = (plan: Plan): string[] => {
    const features = plan.features;
    const list: string[] = [];
    if (features.onlinePayment) list.push(t('plans.features.onlinePayment'));
    if (features.analytics) list.push(t('plans.features.analytics'));
    if (features.customerPortal) list.push(t('plans.features.customerPortal'));
    if (features.reviewBooster) list.push(t('plans.features.reviewBooster'));
    // The dashboard's AI assistant (chat) comes with the plans that have chat limits.
    if (chatAccessOf({ planSlug: plan.slug, billingEnabled: true }).available)
      list.push(t('plans.features.aiAssistant'));
    if (features.whiteLabel) list.push(t('plans.features.whiteLabel'));
    if (features.customDomain) list.push(t('plans.features.customDomain'));
    if (features.prioritySupport)
      list.push(t('plans.features.prioritySupport'));
    return list;
  };

  // Get not included features (features that are false for this plan)
  const getNotIncludedFeatures = (plan: Plan): string[] => {
    const features = plan.features;
    const list: string[] = [];
    if (!features.onlinePayment) list.push(t('plans.features.onlinePayment'));
    if (!features.analytics) list.push(t('plans.features.analytics'));
    if (!features.customerPortal) list.push(t('plans.features.customerPortal'));
    if (!features.reviewBooster) list.push(t('plans.features.reviewBooster'));
    if (!features.whiteLabel) list.push(t('plans.features.whiteLabel'));
    if (!features.customDomain) list.push(t('plans.features.customDomain'));
    if (!features.prioritySupport)
      list.push(t('plans.features.prioritySupport'));
    return list;
  };

  // Get the current plan info. `plans` lists only the plans to buy, so a store on
  // pay-as-you-go, or with no row, falls back to the pay-as-you-go pseudo-plan.
  const currentPlanSlug = subscription?.planSlug || 'pay_as_you_go';
  const currentPlan =
    subscription?.plan ||
    plans.find((p) => p.slug === currentPlanSlug) ||
    (currentPlanSlug === 'pay_as_you_go' ? PAY_AS_YOU_GO_PLAN : plans[0]);
  const showsOfferLabel = offerLabel !== undefined && currentPlan?.price === 0;
  const hasPaidSubscription =
    subscription?.stripeSubscriptionId && currentPlan?.price !== 0;
  // Why the plans are not sold in the store's currency: its live subscription's, or the
  // fallback while the store's currency has no plan prices.
  const currencyNote =
    currency === storeCurrencyCode
      ? null
      : hasLiveSubscription && subscription?.billingCurrency === currency
        ? t('currencyNote.subscription', { currency: currency.toUpperCase() })
        : t('currencyNote.fallback', {
            currency: currency.toUpperCase(),
            storeCurrency: storeCurrency.toUpperCase(),
          });
  const currentPlanPrice = currentPlan
    ? getPrice(currentPlan, subscription?.billingInterval === 'yearly')
    : 0;
  const pendingPlanChange = subscription?.pendingPlanChange ?? null;
  const pendingPlanName = pendingPlanChange
    ? (plans.find((p) => p.slug === pendingPlanChange.planSlug)?.name ??
      pendingPlanChange.planSlug)
    : null;

  return (
    <div className="space-y-[calc(var(--space-xxl)*4/3)]">
      {/* Pay-as-you-go store here only to pick a subscription plan. */}
      {showBackToPayAsYouGo && (
        <Link
          href="/dashboard/settings/subscription"
          className="text-muted-foreground hover:text-foreground inline-flex items-center gap-xs text-body-m"
        >
          <ChevronRight className="h-4 w-4 rotate-180" />
          {t('payAsYouGo.backToUsage')}
        </Link>
      )}

      {/* Alerts */}
      {error && (
        <Alert variant="error">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>{tCommon('error')}</AlertTitle>
          <AlertDescription>{errorText(error)}</AlertDescription>
        </Alert>
      )}

      {showSuccess && (
        <Alert variant="success">
          <CheckCircle className="h-4 w-4" />
          <AlertTitle>{t('alerts.successTitle')}</AlertTitle>
          <AlertDescription>{t('alerts.successDescription')}</AlertDescription>
        </Alert>
      )}

      {showCanceled && (
        <Alert variant="error">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>{t('alerts.canceledTitle')}</AlertTitle>
          <AlertDescription>{t('alerts.canceledDescription')}</AlertDescription>
        </Alert>
      )}

      {subscription?.cancelAtPeriodEnd && subscription.currentPeriodEnd && (
        <Alert
          variant={pendingBillingMode === 'pay_as_you_go' ? 'warning' : 'error'}
        >
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>
            {pendingBillingMode === 'pay_as_you_go'
              ? t('payAsYouGo.switchingAt', {
                  date: format(subscription.currentPeriodEnd, 'dd MMMM yyyy', {
                    locale: dateLocale,
                  }),
                })
              : t('alerts.cancellingAt', {
                  date: format(subscription.currentPeriodEnd, 'dd MMMM yyyy', {
                    locale: dateLocale,
                  }),
                })}
            <Button
              variant="link"
              className="ml-m h-auto p-zero"
              onClick={handleReactivate}
              disabled={loading !== null}
            >
              {pendingBillingMode === 'pay_as_you_go'
                ? t('payAsYouGo.cancelSwitch')
                : t('reactivate')}
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* A plan change that would have left a credit starts at the end of the paid
          period; until then the store keeps its plan, and may keep it for good. */}
      {pendingPlanChange && pendingPlanName && (
        <Alert variant="info">
          <CalendarDays className="h-4 w-4" />
          <AlertDescription>
            {t('pendingPlanChange', {
              currentPlan: currentPlan?.name ?? '',
              date: format(pendingPlanChange.at, 'dd MMMM yyyy', {
                locale: dateLocale,
              }),
              newPlan: pendingPlanName,
              interval: pendingPlanChange.interval,
            })}
            <Button
              variant="link"
              className="ml-m h-auto p-zero"
              onClick={handleKeepCurrentPlan}
              disabled={loading !== null}
            >
              {t('keepCurrentPlan', { plan: currentPlan?.name ?? '' })}
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {subscription?.status === 'past_due' && (
        <Alert variant="error">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>
            {t('alerts.pastDue')}
            <Button
              variant="link"
              className="ml-m h-auto p-zero"
              onClick={handleOpenPortal}
              disabled={loading !== null}
            >
              {t('updatePayment')}
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* Current Plan Overview */}
      <Card className="overflow-hidden pt-zero">
        {/* Money's sky (the Ambre Ciel, still) as a thin band: the plan is named below. */}
        <div aria-hidden className="sky sky-ciel-ambre relative h-2" />
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-l">
              <div
                // The white key: the plan's mark in ink, colour being kept
                // for what is chosen.
                className="bg-card shadow-hairline text-foreground corner-l p-m"
              >
                {currentPlanSlug === 'ultra' ? (
                  <Crown className="h-6 w-6" />
                ) : currentPlanSlug === 'pro' ? (
                  <Sparkles className="h-6 w-6" />
                ) : (
                  <Zap className="h-6 w-6" />
                )}
              </div>
              <div>
                <CardTitle className="text-body-xxl">
                  {currentPlan?.name || 'Pay as you go'}
                </CardTitle>
                <CardDescription>{currentPlan?.description}</CardDescription>
              </div>
            </div>
            {hasPaidSubscription &&
              getStatusBadge(subscription?.status || 'active')}
          </div>
        </CardHeader>
        <CardContent className="space-y-xxl">
          {/* The billing service's words for pay-as-you-go, for a store it bills;
              otherwise the price, in the actual billing currency and interval. */}
          {showsOfferLabel ? (
            <div className="space-y-xs">
              <p className="text-muted-foreground text-body-m">{tBilling('offerTitle')}</p>
              {offerLabel ? (
                <p className="text-body-xxl font-heavy">{offerLabel}</p>
              ) : (
                <p className="text-muted-foreground text-body-m">{tBilling('offerPending')}</p>
              )}
            </div>
          ) : (
            <div className="flex items-baseline gap-xs">
              <span className="text-display-s font-heavy">
                {currentPlanPrice === null ? '—' : formatPrice(currentPlanPrice, currency)}
              </span>
              {currentPlan?.price !== 0 && (
                <span className="text-muted-foreground">
                  /{' '}
                  {subscription?.billingInterval === 'yearly'
                    ? t('year')
                    : t('month')}
                </span>
              )}
              {currentPlan?.price === 0 && (
                <span className="text-muted-foreground ml-m">
                  {t('payAsYouGo.badge')}
                </span>
              )}
            </div>
          )}

          {/* Billing period */}
          {hasPaidSubscription && subscription?.currentPeriodEnd && (
            <div className="text-muted-foreground flex items-center gap-m text-body-m">
              <Calendar className="h-4 w-4" />
              <span>
                {t('currentPlan.nextBilling', {
                  date: format(subscription.currentPeriodEnd, 'dd MMMM yyyy', {
                    locale: dateLocale,
                  }),
                })}
              </span>
            </div>
          )}

          {/* Usage indicators: four across only when the card is wide enough
              for each label in full (a tablet with the sidebar open is not). */}
          <div className="@container">
            <div className="grid grid-cols-2 gap-l @2xl:grid-cols-4">
              {/* Products */}
              <div className={cn(
                'flex items-center gap-l',
                'corner-m edge-s px-l py-m',
                'bg-muted',
              )}>
                <Package className="text-muted-foreground h-4 w-4 flex-shrink-0" />
                <div className="min-w-0">
                  <p className="text-muted-foreground truncate text-body-s">
                    {t('usage.products')}
                  </p>
                  <p className="text-body-m font-medium">
                    {usage.products}
                    <span className="text-muted-foreground font-regular">
                      /{currentPlan?.features.maxProducts ?? '∞'}
                    </span>
                  </p>
                </div>
              </div>

              {/* Reservations */}
              <div className={cn(
                'flex items-center gap-l',
                'corner-m edge-s px-l py-m',
                'bg-muted',
              )}>
                <CalendarDays className="text-muted-foreground h-4 w-4 flex-shrink-0" />
                <div className="min-w-0">
                  <p className="text-muted-foreground truncate text-body-s">
                    {t('usage.reservations')}
                  </p>
                  <p className="text-body-m font-medium">
                    {usage.reservations}
                    <span className="text-muted-foreground font-regular">
                      /{currentPlan?.features.maxReservationsPerMonth ?? '∞'}
                    </span>
                  </p>
                </div>
              </div>

              {/* Collaborators */}
              <div className={cn(
                'flex items-center gap-l',
                'corner-m edge-s px-l py-m',
                'bg-muted',
              )}>
                <Users className="text-muted-foreground h-4 w-4 flex-shrink-0" />
                <div className="min-w-0">
                  <p className="text-muted-foreground truncate text-body-s">
                    {t('usage.collaborators')}
                  </p>
                  <p className="text-body-m font-medium">
                    {usage.collaborators}
                    <span className="text-muted-foreground font-regular">
                      /{usage.collaboratorsLimit ?? '∞'}
                    </span>
                  </p>
                </div>
              </div>

              {/* SMS - with link to SMS page */}
              <Link
                href="/dashboard/sms"
                className={cn(
                  'group flex items-center gap-l',
                  'corner-m edge-s px-l py-m',
                  'bg-muted transition-colors',
                  'hover:bg-well-hover',
                )}
              >
                <MessageSquare className="text-muted-foreground h-4 w-4 flex-shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-muted-foreground truncate text-body-s">
                    {t('usage.sms')}
                  </p>
                  <p className="text-body-m font-medium">
                    {usage.sms}
                    <span className="text-muted-foreground font-regular">
                      /{usage.smsLimit ?? '∞'}
                    </span>
                  </p>
                </div>
                <ChevronRight className="text-muted-foreground h-4 w-4 flex-shrink-0 opacity-0 transition-opacity group-hover:opacity-100" />
              </Link>
            </div>
          </div>

          <Separator />

          {/* Actions */}
          <div className="flex flex-wrap gap-l">
            {canAccessBillingPortal && (
              <Button
                variant="outline"
                onClick={handleOpenPortal}
                disabled={loading === 'portal'}
              >
                <FileText className="mr-m h-4 w-4" />
                {t('billingPortal.openPortal')}
                <ExternalLink className="ml-m h-3 w-3" />
              </Button>
            )}

            {billingSettingsHref && (
              <Button variant="outline" render={<Link href={billingSettingsHref} />}>
                <CreditCard className="mr-m h-4 w-4" />
                {tBilling('manage')}
              </Button>
            )}

            {hasPaidSubscription && !subscription?.cancelAtPeriodEnd && (
              <Button
                variant="destructive-ghost"
                onClick={handleCancelClick}
                disabled={loading === 'cancel'}
              >
                {t('cancelSubscription')}
              </Button>
            )}

            {/* Owner-autonomous switch to pay-as-you-go — links to the tariffs
                preview first (hidden when already scheduled or when the store is
                on pay-as-you-go already). */}
            {!showBackToPayAsYouGo &&
              currentPlan?.price !== 0 &&
              pendingBillingMode !== 'pay_as_you_go' && (
                <Button
                  variant="outline"
                  render={
                    <Link href="/dashboard/settings/subscription?payg=1" />
                  }
                >
                  <Zap className="mr-m h-4 w-4" />
                  {t('payAsYouGo.switchCta')}
                </Button>
              )}
          </div>
        </CardContent>
      </Card>

      {/* Plans Section */}
      <div className="space-y-xl">
        <div className="flex flex-col gap-xl sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="flex items-center gap-m text-body-xl font-heavy">
              <Crown className="h-5 w-5" />
              {hasPaidSubscription
                ? t('changePlan')
                : t('noSubscription.title')}
            </h2>
            <p className="text-muted-foreground mt-xs text-body-m">
              {hasPaidSubscription
                ? t('changePlanDescription')
                : t('noSubscription.description')}
            </p>
            {currencyNote && (
              <p className="text-muted-foreground mt-xs text-body-s">{currencyNote}</p>
            )}
          </div>

          {/* Billing Toggle */}
          <div className="flex flex-wrap items-center gap-l">
            {/* Billing Toggle */}
            <div className="bg-muted flex items-center gap-m corner-full px-l py-s">
              <Label
                htmlFor="billing-toggle"
                className={cn(
                  'cursor-pointer text-body-m',
                  !isYearly && 'font-heavy',
                )}
              >
                {t('monthly')}
              </Label>
              <Switch
                id="billing-toggle"
                checked={isYearly}
                onCheckedChange={setIsYearly}
              />
              <Label
                htmlFor="billing-toggle"
                className={cn(
                  'flex cursor-pointer items-center gap-s text-body-m',
                  isYearly && 'font-heavy',
                )}
              >
                {t('yearly')}
                <Badge variant="success" className="text-body-s">
                  -17%
                </Badge>
              </Label>
            </div>
          </div>
        </div>

        {/* Discount Banner - integrated into plans section */}
        {hasDiscount && (
          <div className="mb-[calc(var(--space-xxl)*4/3)] flex justify-center">
            <Alert variant="success" className="w-fit">
              <Gift />
              <AlertTitle>
                {discountDurationMonths === 0
                  ? t('discount.permanent', { percent: discountPercent })
                  : t('discount.limited', {
                      percent: discountPercent,
                      months: discountDurationMonths,
                    })}
              </AlertTitle>
            </Alert>
          </div>
        )}

        {/* Plan Cards */}
        <div className="grid gap-xl md:grid-cols-2">
          {plans.map((plan) => {
            // Null: no amount in this currency, and the plan is not available.
            const planPrice = getPrice(plan);
            const originalPrice = planPrice ?? 0;
            const discountedPrice = hasDiscount
              ? applyDiscount(originalPrice, discountPercent)
              : originalPrice;
            const isFree = plan.price === 0;
            const isAvailable = canChangePlan(plan);
            const isCurrent = isCurrentPlan(plan);

            // Check if user is on this exact plan + billing interval
            const currentBillingInterval = subscription?.billingInterval;
            const selectedInterval = isYearly ? 'yearly' : 'monthly';
            const isExactCurrentPlan =
              isCurrent && currentBillingInterval === selectedInterval;
            const action = planButtonAction({
              isFree,
              isAvailable,
              isExactCurrentPlan,
              hasLiveSubscription,
            });

            // Determine button label
            const getButtonLabel = () => {
              if (loading === plan.slug) return t('processing');
              if (isFree) return t('freePlan');
              if (!isAvailable) return t('notAvailable');
              if (isExactCurrentPlan) return t('currentPlanBadge');
              if (isCurrent) {
                // Current plan but different billing cycle
                return isYearly ? t('switchToYearly') : t('switchToMonthly');
              }
              return t('selectPlan');
            };

            return (
              <Card
                key={plan.slug}
                className={cn(
                  'relative flex flex-col transition-all duration-200',
                  plan.isPopular &&
                    !isCurrent &&
                    'border-primary scale-[1.02]',
                  isCurrent && 'ring-primary bg-primary/5 ring-2',
                )}
              >
                {plan.isPopular && !isCurrent && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                    <Badge className="flex items-center gap-xs px-l py-xs">
                      <SparklesSolidIcon className="h-3 w-3" />
                      {t('popular')}
                    </Badge>
                  </div>
                )}

                {isCurrent && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                    <Badge variant="secondary" className="flex items-center gap-xs px-l py-xs">
                      <CheckSolidIcon className="h-3 w-3" />
                      {t('currentPlanBadge')}
                    </Badge>
                  </div>
                )}

                <CardHeader className="pt-xxl pb-zero text-center">
                  {/* Plan icon */}
                  <div
                    className={cn(
                      'flex h-10 w-10 items-center justify-center',
                      'mx-auto mb-m corner-full',
                      'bg-card shadow-hairline text-foreground',
                    )}
                  >
                    {plan.slug === 'pro' && <Sparkles className="h-5 w-5" />}
                    {plan.slug === 'ultra' && <Crown className="h-5 w-5" />}
                  </div>
                  <CardTitle className="text-body-l">{plan.name}</CardTitle>
                  <CardDescription className="text-body-s">
                    {plan.description}
                  </CardDescription>
                </CardHeader>

                <CardContent className="flex-1 pt-l">
                  {/* Pricing with discount */}
                  <div className="mb-xl text-center">
                    {planPrice === null ? (
                      <span className="text-muted-foreground text-display-xs font-heavy">—</span>
                    ) : hasDiscount && !isFree ? (
                      <div className="space-y-xxs">
                        <div className="flex items-center justify-center gap-m">
                          <span className="text-muted-foreground text-body-l line-through">
                            {formatPrice(originalPrice, currency)}
                          </span>
                          <Badge variant="success" className="text-body-s">
                            -{discountPercent}%
                          </Badge>
                        </div>
                        <div>
                          <span className="text-display-xs font-heavy text-success">
                            {formatPrice(discountedPrice, currency)}
                          </span>
                          <span className="text-muted-foreground ml-xs text-body-m">
                            {t('excludingTax')} /{' '}
                            {isYearly ? t('year') : t('month')}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div>
                        <span className="text-display-xs font-heavy">
                          {formatPrice(originalPrice, currency)}
                        </span>
                        {!isFree && (
                          <span className="text-muted-foreground ml-xs text-body-m">
                            {t('excludingTax')} /{' '}
                            {isYearly ? t('year') : t('month')}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* All included features */}
                  <ul className="space-y-m">
                    {/* Key limits */}
                    {getKeyLimits(plan).map((feature, index) => (
                      <li
                        key={`limit-${index}`}
                        className="flex items-start gap-m"
                      >
                        <Check className="text-primary mt-xxs h-4 w-4 flex-shrink-0" />
                        <span className="text-body-m">{feature}</span>
                      </li>
                    ))}
                    {/* Included extras */}
                    {getIncludedExtras(plan).map((feature, index) => (
                      <li
                        key={`extra-${index}`}
                        className="flex items-start gap-m"
                      >
                        <Check className="text-primary mt-xxs h-4 w-4 flex-shrink-0" />
                        <span className="text-body-m">{feature}</span>
                      </li>
                    ))}
                  </ul>

                  {/* Separator and not included features (only show if there are some) */}
                  {getNotIncludedFeatures(plan).length > 0 && (
                    <>
                      <Separator className="my-l" />
                      <ul className="space-y-m">
                        {getNotIncludedFeatures(plan).map((feature, index) => (
                          <li
                            key={`not-${index}`}
                            className="flex items-start gap-m"
                          >
                            <X className="text-muted-foreground/70 mt-xxs h-4 w-4 flex-shrink-0" />
                            <span className="text-muted-foreground/85 text-body-m">
                              {feature}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </CardContent>

                <CardFooter className="pt-l">
                  <Button
                    className="w-full"
                    variant={
                      isCurrent
                        ? 'outline'
                        : plan.isPopular
                          ? 'default'
                          : 'outline'
                    }
                    size="lg"
                    onClick={() =>
                      action === 'change'
                        ? setPendingChange({
                            plan,
                            interval: selectedInterval,
                            currency,
                            price: discountedPrice,
                          })
                        : handleSubscribe(plan.slug)
                    }
                    disabled={loading !== null || action === 'none'}
                  >
                    {getButtonLabel()}
                  </Button>
                </CardFooter>
              </Card>
            );
          })}
        </div>

        {/* Prices excluding tax note */}
        <p className="text-muted-foreground text-center text-body-s">
          {t('pricesExcludingTax')}
        </p>
      </div>

      {/* Plan change on the live subscription: confirmed first, with the plan's price and
          what Stripe says the change does, once it has said it. */}
      <Dialog
        open={pendingChange !== null}
        onOpenChange={(open) => {
          if (!open && loading === null) closeChangeDialog();
        }}
      >
        <DialogPopup className="sm:max-w-md">
          <DialogHeader sky="ambre" layout="hero" heroKey={<PlanFillIcon />}>
            <DialogTitle>{t('changePlan')}</DialogTitle>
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
                  changePreview.status === 'error'
                    ? errorText(changePreview.error)
                    : changeError && errorText(changeError)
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
              {tCommon('cancel')}
            </Button>
            <Button
              onClick={handleChangePlan}
              disabled={loading !== null || !canConfirmPlanChange(changePreview)}
            >
              {loading !== null ? t('processing') : tCommon('confirm')}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      {/* Cancel Subscription Modal */}
      {/* Like the plan change: the dialog stays until the cancellation has answered. */}
      <Dialog
        open={showCancelModal}
        onOpenChange={(open) => {
          if (!open && loading === 'cancel') return;
          setShowCancelModal(open);
        }}
      >
        <DialogPopup className="sm:max-w-md">
          <DialogHeader>
            <DialogIcon tone="destructive">
              <AlertTriangle />
            </DialogIcon>
            <DialogTitle>{t('cancelModal.title')}</DialogTitle>
            <DialogDescription>{t('cancelModal.description')}</DialogDescription>
          </DialogHeader>

          <DialogPanel>
            <div className="space-y-l py-xl">
              <Alert variant="error">
                <Package />
                <AlertTitle>{t('cancelModal.limit1')}</AlertTitle>
              </Alert>
              <Alert variant="error">
                <CalendarDays />
                <AlertTitle>{t('cancelModal.limit2')}</AlertTitle>
              </Alert>
              <Alert variant="error">
                <Users />
                <AlertTitle>{t('cancelModal.limit3')}</AlertTitle>
              </Alert>
            </div>

            {subscription?.currentPeriodEnd && (
              <div className="bg-muted text-muted-foreground corner-m p-l text-center text-body-m">
                {t('cancelModal.keepAccess', {
                  date: format(subscription.currentPeriodEnd, 'dd MMMM yyyy', {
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
              disabled={loading === 'cancel'}
            >
              {t('cancelModal.cancel')}
            </Button>
            <Button
              variant="destructive"
              size="xl"
              onClick={handleCancelConfirm}
              isPending={loading === 'cancel'}
            >
              {t('cancelModal.confirm')}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </div>
  );
}
