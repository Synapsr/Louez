import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getMessages, getTranslations } from "next-intl/server";

import { UiLabelsProvider } from "@louez/ui";

import { MarketplaceChannelBadge } from "@/components/storefront/shell/marketplace-channel-badge";
import { ReservationGateOwnerBanner } from "@/components/storefront/shell/reservation-gate-owner-banner";
import {
  StorefrontProviders,
  type StorefrontShellVariant,
} from "@/components/storefront/shell/storefront-providers";
import { StorefrontShell } from "@/components/storefront/shell/storefront-shell";
import { DemoStoreBanner } from "@/components/storefront/shell/demo-store-banner";
import { DemoStorefrontGuide } from "@/components/storefront/shell/demo-storefront-guide";
import { TestModeBanner } from "@/components/storefront/shell/test-mode-banner";
import { NewVersionNotice } from "@/components/shared/new-version-notice";
import { env } from "@/env";
import { isAdvisorActiveForStore } from "@/lib/ai/advisor/eligibility";
import { isBillingEnabled } from "@/lib/billing/mode";
import { getDemoStorefrontGuide } from "@/lib/demo/demo-storefront";
import { isEmbedRequest } from "@/lib/embed/util.embed-request";
import { getStorePlan } from "@/lib/plan-limits";
import { getStoreBySlug } from "@/lib/storefront/get-store-by-slug";
import { loadLouezCreditTarget } from "@/lib/storefront/louez-credit.queries";
import { DEFAULT_STORE_THEME, type StoreThemeInput } from "@/lib/theme/util.store-theme";
import { getStorefrontPathPrefix } from "@/lib/util.storefront-host";
import { getCustomerInitials } from "@/lib/utils/util.storefront-chrome";

import { getCustomerSession } from "./account/actions";

interface StorefrontLayoutProps {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}

/**
 * Embed and marketplace are decided by the proxy alone: it strips any
 * caller-provided header and sets these from the route, query and cookie.
 */
const resolveShellVariant = (requestHeaders: Headers): StorefrontShellVariant => {
  if (isEmbedRequest(requestHeaders)) {
    return "bare";
  }

  return requestHeaders.get("x-sales-channel") === "marketplace" ? "marketplace" : "store";
};

export const StorefrontLayoutContent = async ({ children, params }: StorefrontLayoutProps) => {
  const { slug } = await params;

  // Shares the request's single store read with the layout metadata; the
  // layout already answered 404 for an unknown store, this guard only
  // narrows the type.
  const store = await getStoreBySlug(slug);

  if (!store) {
    notFound();
  }

  const requestHeaders = await headers();
  const variant = resolveShellVariant(requestHeaders);

  // The advisor is opt-in per store and needs the platform AI config; the
  // customer session only matters where the account button is shown; the footer
  // credit, wherever there is a footer (unless the store is white-labeled on Ultra).
  const checkWhiteLabel = variant === "store" && isBillingEnabled();
  const [messages, basePath, advisorEnabled, customerSession, storePlan, demoGuide, tCommon] =
    await Promise.all([
      getMessages(),
      getStorefrontPathPrefix(store.slug),
      variant === "bare" ? Promise.resolve(false) : isAdvisorActiveForStore(store),
      variant === "store" ? getCustomerSession(store.slug) : Promise.resolve(null),
      checkWhiteLabel ? getStorePlan(store.id) : Promise.resolve(null),
      variant === "store" && store.demoVertical
        ? getDemoStorefrontGuide(store)
        : Promise.resolve(null),
      getTranslations("common"),
    ]);

  const hideLouezBranding = Boolean(checkWhiteLabel && storePlan?.features.whiteLabel);
  const louezCredit =
    variant === "bare" || hideLouezBranding ? null : await loadLouezCreditTarget(store);

  const theme: StoreThemeInput = store.theme ?? DEFAULT_STORE_THEME;
  const customerInitials = customerSession ? getCustomerInitials(customerSession.customer) : null;

  return (
    <StorefrontProviders
      store={store}
      variant={variant}
      basePath={basePath}
      messages={messages}
      advisorEnabled={advisorEnabled}
    >
      {/* Words for the UI library's own icon buttons (the × of dialogs, chips). */}
      <UiLabelsProvider labels={{ close: tCommon("close"), remove: tCommon("remove") }}>
        <StorefrontShell
          store={store}
          theme={theme}
          variant={variant}
          advisorEnabled={advisorEnabled}
          louezCredit={louezCredit}
          hideLouezBranding={hideLouezBranding}
          customerInitials={customerInitials}
          customerIdentity={
            customerSession
              ? {
                  firstName: customerSession.customer.firstName,
                  lastName: customerSession.customer.lastName,
                  email: customerSession.customer.email,
                }
              : null
          }
          channelBadge={
            variant === "marketplace" ? (
              <MarketplaceChannelBadge marketplaceUrl={env.MARKETPLACE_URL} />
            ) : undefined
          }
          ownerNotice={
            // The card gate's owner-only line, and the test mode's; nothing outside service mode.
            variant === "store" ? (
              <Suspense fallback={null}>
                {store.demoVertical ? <DemoStoreBanner /> : null}
                <TestModeBanner storeId={store.id} basePath={basePath} />
                <ReservationGateOwnerBanner storeId={store.id} />
              </Suspense>
            ) : undefined
          }
        >
          {children}
        </StorefrontShell>
        {/* Not in the widget on the renter's own site: its page is theirs. */}
        {variant === "bare" ? null : <NewVersionNotice audience="storefront" />}
        {demoGuide ? <DemoStorefrontGuide storeId={store.id} guide={demoGuide} /> : null}
      </UiLabelsProvider>
    </StorefrontProviders>
  );
};
