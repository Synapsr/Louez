import { visiblePlanTerms } from "@/lib/billing/plan-terms";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import { MessageSquare } from "lucide-react";
import { after, connection } from "next/server";

import { legacyBillingApplies } from "@/lib/billing/policy";
import { requirePlatformBilling } from "@/lib/billing/require-billing";
import { getCurrentStore } from "@/lib/store-context";
import { NativePlanSummary } from "@/components/native/native-plan-summary";
import { getNativeAppContext } from "@/lib/native/app-context.server";
import { hasLiveSubscription } from "@/lib/stripe/subscription-status";
import { syncStorePaymentMethodStatus } from "@/lib/discord/platform-notifications";
import {
  getSubscriptionWithPlan,
  getPlans,
  hasStripeCustomer,
  storeHasDefaultPaymentMethod,
} from "@/lib/stripe/subscriptions";
import { getStoreUsage, canAddTeamMember, canSendSms, getStorePlan } from "@/lib/plan-limits";
import {
  getStoreBilling,
  getCurrentMonthUsage,
  getRecentPayAsYouGoInvoices,
  summarizePayAsYouGoBands,
} from "@/lib/pay-as-you-go";
import { getAiCreditsInfo, microToCredits } from "@/lib/ai/advisor/credits";
import { areAiCreditsEnabled, getAiCreditPackages } from "@/lib/plans";
import { getPlanPagePricing } from "@/lib/billing/plan-pricing";
import { Button } from "@louez/ui";
import {
  PageHeader,
  PageHeaderActions,
  PageHeaderContent,
  PageHeaderDescription,
  PageHeaderTitle,
} from "@louez/ui/components/page-header";
import { SubscriptionManagement } from "./subscription-management";
import { PayAsYouGoSummary } from "./pay-as-you-go-summary";
import { getPayAsYouGoPlanOffers } from "./pay-as-you-go-plans";
import { PayAsYouGoPreview } from "./pay-as-you-go-preview";
import { AiCreditsSection, type AiCreditsSectionProps } from "../ai-assistant/ai-credits-section";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export default async function SubscriptionPage({
  searchParams,
}: {
  searchParams: Promise<{
    success?: string;
    canceled?: string;
    plans?: string;
    payg?: string;
    topup?: string;
  }>;
}) {
  // Read LOUEZ_BILLING at request time: before a dynamic API, Cache Components
  // would run this check during the build, which has no LOUEZ_BILLING, and serve a 404.
  await connection();
  requirePlatformBilling();
  const store = await getCurrentStore();

  if (!store) {
    redirect("/onboarding");
  }
  // This page sits behind a redirect to the settings one (next.config.ts), which also
  // sells plans to a store the billing service bills, without Louez's usage summary.
  if (!(await legacyBillingApplies(store.id, new Date()))) {
    redirect("/dashboard/settings/subscription");
  }

  const t = await getTranslations("dashboard.settings.subscription");
  // Inside the Louez app: the plan, and nothing to buy (lib/native/purchases.ts).
  if ((await getNativeAppContext()).isNativeApp) {
    return (
      <div className="space-y-[calc(var(--space-xxl)*4/3)]">
        <PageHeader>
          <PageHeaderContent>
            <PageHeaderTitle>{t("label")}</PageHeaderTitle>
          </PageHeaderContent>
        </PageHeader>
        <NativePlanSummary storeId={store.id} />
      </div>
    );
  }
  const params = await searchParams;
  const terms = await visiblePlanTerms(store.id);

  // Pay-as-you-go stores get a usage summary instead of the plan grid — unless they
  // explicitly asked to see the plans (?plans=1) to switch to a subscription.
  const billing = await getStoreBilling(store.id);

  // AI credit recharge (cloud commercial add-on), surfaced on the billing page
  // in compact form (balance + recharge). Null unless the operator enabled it,
  // and skipped on the transient PAYG-tariff preview (which never renders it).
  const isPayAsYouGoPreview = Boolean(params.payg) && billing.billingMode !== "pay_as_you_go";
  let credits: AiCreditsSectionProps | null = null;
  if (areAiCreditsEnabled() && !isPayAsYouGoPreview) {
    const plan = await getStorePlan(store.id);
    const info = await getAiCreditsInfo(store.id, plan);
    const packages = getAiCreditPackages();
    credits = {
      monthlyIncludedCredits:
        info.monthlyIncludedMicro === null ? null : microToCredits(info.monthlyIncludedMicro),
      monthlyRemainingCredits:
        info.monthlyRemainingMicro === null ? null : microToCredits(info.monthlyRemainingMicro),
      prepaidCredits: microToCredits(info.prepaidBalanceMicro),
      autoTopup: {
        enabled: info.autoTopupEnabled,
        thresholdCredits: info.autoTopupThresholdMicro
          ? microToCredits(info.autoTopupThresholdMicro)
          : 0,
        packIndex: packages.findIndex(
          (p) => p.credits === info.autoTopupCredits && p.priceCents === info.autoTopupPriceCents,
        ),
      },
      packages,
      history: [],
      topupStatus: params.topup === "success" || params.topup === "cancelled" ? params.topup : null,
      compact: true,
      returnPath: "/dashboard/subscription",
    };
  }

  if (billing.billingMode === "pay_as_you_go" && !params.plans) {
    const [usage, invoices, hasPaymentMethod] = await Promise.all([
      getCurrentMonthUsage(store.id, new Date(), billing),
      getRecentPayAsYouGoInvoices(store.id),
      storeHasDefaultPaymentMethod(store.id),
    ]);

    // Sync the owner's card status to fromHello (drives activation journeys:
    // nudge pay-as-you-go owners to add a card and "lock" their offer).
    after(() => syncStorePaymentMethodStatus(store.id, hasPaymentMethod));

    const planOffers = await getPayAsYouGoPlanOffers(store.settings?.currency || "EUR");
    const paygSubscription = await getSubscriptionWithPlan(store.id);
    return (
      <div className="space-y-[calc(var(--space-xxl)*4/3)]">
        <PageHeader>
          <PageHeaderContent>
            <PageHeaderTitle>{t("label")}</PageHeaderTitle>
            <PageHeaderDescription>{t("description")}</PageHeaderDescription>
          </PageHeaderContent>
        </PageHeader>

        <PayAsYouGoSummary
          offer={terms}
          billingMonth={usage.billingMonth}
          locationCount={usage.locationCount}
          collectedAtSourceCents={usage.collectedAtSourceCents}
          dueCents={usage.dueCents}
          currency={usage.currency}
          flatRateCents={usage.config.flatRateCents}
          bands={usage.bands}
          hasPaymentMethod={hasPaymentMethod}
          invoices={invoices}
          freeReservationsRemaining={billing.freeReservationsRemaining}
          freeReservationsGranted={billing.freeReservationsGranted}
          plans={planOffers.plans}
          planCurrency={planOffers.currency}
          aiCreditsEnabled={planOffers.aiCreditsEnabled}
          discountPercent={store.discountPercent}
          discountDurationMonths={store.discountDurationMonths}
          hasLiveSubscription={hasLiveSubscription(paygSubscription)}
        />

        {credits && <AiCreditsSection {...credits} />}
      </div>
    );
  }

  const isPayAsYouGo = billing.billingMode === "pay_as_you_go";

  // Get subscription with plan from code
  const subscription = await getSubscriptionWithPlan(store.id);

  // Subscription store previewing the pay-as-you-go tariffs before activating.
  if (params.payg && !isPayAsYouGo) {
    return (
      <div className="space-y-[calc(var(--space-xxl)*4/3)]">
        <PageHeader>
          <PageHeaderContent>
            <PageHeaderTitle>{t("label")}</PageHeaderTitle>
            <PageHeaderDescription>{t("description")}</PageHeaderDescription>
          </PageHeaderContent>
        </PageHeader>

        <PayAsYouGoPreview
          flatRateCents={billing.config.flatRateCents}
          bands={summarizePayAsYouGoBands(billing.config)}
          currency={billing.config.currency}
          isPaidPlan={Boolean(subscription?.stripeSubscriptionId)}
        />
      </div>
    );
  }

  // Get all plans from code
  const plans = getPlans();

  // Check if store has a Stripe customer (for billing portal access)
  const canAccessBillingPortal = await hasStripeCustomer(store.id);

  // Get current usage statistics, and the currency the plans are sold in
  const isLive = hasLiveSubscription(subscription);
  const storeCurrency = store.settings?.currency || "EUR";
  const [usage, teamStatus, smsStatus, pricing] = await Promise.all([
    getStoreUsage(store.id),
    canAddTeamMember(store.id),
    canSendSms(store.id),
    getPlanPagePricing({
      storeCurrency,
      liveCurrency: isLive ? (subscription?.billingCurrency ?? null) : null,
    }),
  ]);

  const tSms = await getTranslations("dashboard.sms");

  return (
    <div className="space-y-[calc(var(--space-xxl)*4/3)]">
      <PageHeader>
        <PageHeaderContent>
          <PageHeaderTitle>{t("label")}</PageHeaderTitle>
          <PageHeaderDescription>{t("description")}</PageHeaderDescription>
        </PageHeaderContent>
        <PageHeaderActions>
          <Button variant="outline" render={<Link href="/dashboard/sms" />}>
            <MessageSquare className="mr-m h-4 w-4" />
            {tSms("title")}
          </Button>
        </PageHeaderActions>
      </PageHeader>

      <SubscriptionManagement
        offer={terms}
        subscription={subscription}
        plans={plans}
        aiCreditsEnabled={areAiCreditsEnabled()}
        pricing={pricing}
        storeCurrency={storeCurrency}
        canAccessBillingPortal={canAccessBillingPortal}
        showSuccess={params.success === "true"}
        showCanceled={params.canceled === "true"}
        usage={{
          products: usage.products,
          reservations: usage.reservationsThisMonth,
          customers: usage.customers,
          collaborators: teamStatus.current,
          collaboratorsLimit: teamStatus.limit,
          sms: smsStatus.current,
          smsLimit: smsStatus.limit,
        }}
        discountPercent={store.discountPercent}
        discountDurationMonths={store.discountDurationMonths}
        pendingBillingMode={subscription?.pendingBillingMode ?? null}
        showBackToPayAsYouGo={isPayAsYouGo}
        hasLiveSubscription={isLive}
      />

      {credits && <AiCreditsSection {...credits} />}
    </div>
  );
}
