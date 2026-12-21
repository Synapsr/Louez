import { redirect } from "next/navigation";
import { after, connection } from "next/server";

import { getLocale, getTranslations } from "next-intl/server";

import { ExtraFeaturesSection } from "@/app/(dashboard)/dashboard/subscription/extra-features-section";
import { PayAsYouGoPreview } from "@/app/(dashboard)/dashboard/subscription/pay-as-you-go-preview";
import { PayAsYouGoSummary } from "@/app/(dashboard)/dashboard/subscription/pay-as-you-go-summary";
import { getPayAsYouGoPlanOffers } from "@/app/(dashboard)/dashboard/subscription/pay-as-you-go-plans";
import {
  SubscriptionManagement,
  type SubscriptionManagementProps,
} from "@/app/(dashboard)/dashboard/subscription/subscription-management";
import { SettingsPageShell } from "@/components/dashboard/settings-page-shell";
import { NativePlanSummary } from "@/components/native/native-plan-summary";
import { getNativeAppContext } from "@/lib/native/app-context.server";
import { BILLING_SETTINGS_PATH } from "@/lib/billing/billing-routes";
import { getBillingAccess } from "@/lib/billing/billing-access";
import { getPlanPagePricing } from "@/lib/billing/plan-pricing";
import { visiblePlanTerms } from "@/lib/billing/plan-terms";
import {
  getEffectivePolicy,
  getUncreatedStorePolicy,
  legacyBillingApplies,
} from "@/lib/billing/policy";
import { requirePlatformBilling } from "@/lib/billing/require-billing";
import { describeNewStoreSubscriptionPage } from "@/lib/billing/subscription-page";
import { syncStorePaymentMethodStatus } from "@/lib/discord/platform-notifications";
import {
  getCurrentMonthUsage,
  getRecentPayAsYouGoInvoices,
  getStoreBilling,
  summarizePayAsYouGoBands,
} from "@/lib/pay-as-you-go";
import {
  canAddTeamMember,
  getSmsQuotaStatus,
  getStorePlan,
  getStoreUsage,
} from "@/lib/plan-limits";
import { isCurrentUserPlatformAdmin } from "@/lib/platform-admin";
import { areAiCreditsEnabled } from "@/lib/plans";
import { hasLiveSubscription } from "@/lib/stripe/subscription-status";
import {
  getPlans,
  getSubscriptionWithPlan,
  hasStripeCustomer,
  storeHasDefaultPaymentMethod,
} from "@/lib/stripe/subscriptions";
import { getCurrentStore } from "@/lib/store-context";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

type SettingsSubscriptionPageProps = {
  searchParams: Promise<{
    canceled?: string;
    payg?: string;
    plans?: string;
    success?: string;
  }>;
};

/**
 * "Abonnement": Louez's plans, for every store (louez-billing docs/api, README §8.7).
 * A store Louez's legacy code bills also gets its pay-as-you-go usage and invoices. A
 * store the billing service bills gets the plans at once, with the service's words for
 * pay-as-you-go and a link to its billing settings.
 */
const SettingsSubscriptionPage = async ({ searchParams }: SettingsSubscriptionPageProps) => {
  // Read LOUEZ_BILLING at request time: before a dynamic API, Cache Components
  // would run this check during the build, which has no LOUEZ_BILLING, and serve a 404.
  await connection();
  requirePlatformBilling();
  const store = await getCurrentStore();

  if (!store) {
    redirect("/onboarding");
  }

  const t = await getTranslations("dashboard.settings.subscription");
  // Inside the Louez app: the plan, and nothing to buy (lib/native/purchases.ts).
  if ((await getNativeAppContext()).isNativeApp) {
    const { extraFeatures } = await getStorePlan(store.id);
    return (
      <SettingsPageShell title={t("label")}>
        <ExtraFeaturesSection features={extraFeatures} />
        <NativePlanSummary storeId={store.id} />
      </SettingsPageShell>
    );
  }
  const [params, { extraFeatures }, terms] = await Promise.all([
    searchParams,
    getStorePlan(store.id),
    visiblePlanTerms(store.id),
  ]);
  const now = new Date();

  let grid: Pick<
    SubscriptionManagementProps,
    | "subscription"
    | "canAccessBillingPortal"
    | "pendingBillingMode"
    | "showBackToPayAsYouGo"
    | "hasLiveSubscription"
    | "offerLabel"
    | "billingSettingsHref"
  >;

  if (await legacyBillingApplies(store.id, now)) {
    const billing = await getStoreBilling(store.id);

    if (billing.billingMode === "pay_as_you_go" && !params.plans) {
      const [usage, invoices, hasPaymentMethod] = await Promise.all([
        getCurrentMonthUsage(store.id, now, billing),
        getRecentPayAsYouGoInvoices(store.id),
        storeHasDefaultPaymentMethod(store.id),
      ]);

      after(() => syncStorePaymentMethodStatus(store.id, hasPaymentMethod));

      const planOffers = await getPayAsYouGoPlanOffers(store.settings?.currency || "EUR");
      const paygSubscription = await getSubscriptionWithPlan(store.id);
      return (
        <SettingsPageShell title={t("label")} description={t("description")}>
          <ExtraFeaturesSection features={extraFeatures} />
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
        </SettingsPageShell>
      );
    }

    const isPayAsYouGo = billing.billingMode === "pay_as_you_go";
    const subscription = await getSubscriptionWithPlan(store.id);

    if (params.payg && !isPayAsYouGo) {
      return (
        <SettingsPageShell title={t("label")} description={t("description")}>
          <PayAsYouGoPreview
            flatRateCents={billing.config.flatRateCents}
            bands={summarizePayAsYouGoBands(billing.config)}
            currency={billing.config.currency}
            isPaidPlan={Boolean(subscription?.stripeSubscriptionId)}
          />
        </SettingsPageShell>
      );
    }

    grid = {
      subscription,
      canAccessBillingPortal: await hasStripeCustomer(store.id),
      pendingBillingMode: subscription?.pendingBillingMode ?? null,
      showBackToPayAsYouGo: isPayAsYouGo,
      hasLiveSubscription: hasLiveSubscription(subscription),
    };
  } else {
    const [subscription, policy, defaultPolicy, locale, access] = await Promise.all([
      getSubscriptionWithPlan(store.id),
      getEffectivePolicy(store.id, now),
      getUncreatedStorePolicy(now),
      getLocale(),
      isCurrentUserPlatformAdmin().then((isAdmin) => getBillingAccess(store, isAdmin, now)),
    ]);
    const page = describeNewStoreSubscriptionPage({
      row: subscription,
      wantsPayAsYouGoPreview: Boolean(params.payg),
      policy,
      defaultPolicy,
      locale,
    });

    if (page.kind === "payg_preview") {
      return (
        <SettingsPageShell title={t("label")} description={t("description")}>
          <PayAsYouGoPreview offerLabel={page.offerLabel} isPaidPlan />
        </SettingsPageShell>
      );
    }

    grid = {
      subscription,
      canAccessBillingPortal: page.canAccessBillingPortal,
      pendingBillingMode: subscription?.pendingBillingMode ?? null,
      showBackToPayAsYouGo: false,
      hasLiveSubscription: page.hasLiveSubscription,
      offerLabel: page.offerLabel,
      billingSettingsHref: access ? BILLING_SETTINGS_PATH : undefined,
    };
  }

  const plans = getPlans();
  const storeCurrency = store.settings?.currency || "EUR";
  const [usage, teamStatus, smsStatus, pricing] = await Promise.all([
    getStoreUsage(store.id),
    canAddTeamMember(store.id),
    getSmsQuotaStatus(store.id),
    getPlanPagePricing({
      storeCurrency,
      liveCurrency: grid.hasLiveSubscription ? (grid.subscription?.billingCurrency ?? null) : null,
    }),
  ]);
  return (
    <SettingsPageShell title={t("label")} description={t("description")}>
      <ExtraFeaturesSection features={extraFeatures} />
      <SubscriptionManagement
        offer={terms}
        {...grid}
        plans={plans}
        aiCreditsEnabled={areAiCreditsEnabled()}
        pricing={pricing}
        storeCurrency={storeCurrency}
        showSuccess={params.success === "true"}
        showCanceled={params.canceled === "true"}
        usage={{
          products: usage.products,
          reservations: usage.reservationsThisMonth,
          customers: usage.customers,
          collaborators: teamStatus.current,
          collaboratorsLimit: teamStatus.limit,
          sms: smsStatus.planUsed,
          smsLimit: smsStatus.planLimit,
        }}
        sms={{
          prepaidBalance: smsStatus.prepaidBalance,
          canTopup: smsStatus.canTopup,
          topupPriceCents: smsStatus.topupPriceCents,
          planSlug: smsStatus.planSlug,
        }}
        discountPercent={store.discountPercent}
        discountDurationMonths={store.discountDurationMonths}
      />
    </SettingsPageShell>
  );
};

export default SettingsSubscriptionPage;
