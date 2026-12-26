import { DashboardContentFrame } from "@/components/dashboard/dashboard-content-frame";
import { Suspense } from "react";

import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { storeHasAgentConnection } from "@louez/api/services/agent-grants";
import { db, users } from "@louez/db";
import type { StoreSettings } from "@louez/types";
import { SidebarProvider } from "@louez/ui";

import { env } from "@/env";

import { DemoBanner } from "@/components/demo/demo-banner";
import { DemoGuide } from "@/components/demo/demo-guide";
import { DashboardBreadcrumbs } from "@/components/dashboard/dashboard-breadcrumbs";
import { DashboardBreadcrumbsProvider } from "@/components/dashboard/dashboard-breadcrumbs-context";
import { DashboardHeaderActions } from "@/components/dashboard/dashboard-header-actions";
import { ChatDock } from "@/components/dashboard/ai-chat/chat-dock";
import { ChatDockProvider } from "@/components/dashboard/ai-chat/chat-dock-context";
import { AiDataConsentProvider } from "@/components/dashboard/ai-consent/ai-data-consent-provider";
import { aiDataConsentStateOf } from "@/components/dashboard/ai-consent/util.ai-data-consent";
import { DashboardSidebarTrigger } from "@/components/dashboard/dashboard-sidebar-trigger";
import { DashboardThemeShortcut } from "@/components/dashboard/dashboard-theme-shortcut";
import { PreviousPathnameTracker } from "@/components/dashboard/previous-pathname-tracker";
import { MobileTabBar } from "@/components/dashboard/mobile-tab-bar";
import { NativeDashboardBridge } from "@/components/native/native-dashboard-bridge";
import { ReservationGateBanner } from "@/components/dashboard/reservation-gate-banner";
import { ReservationPollingProvider } from "@/components/dashboard/reservation-polling-provider";
import { SettingsSearchFocus } from "@/components/dashboard/settings-search-focus";
import { DashboardSidebar, type DashboardSidebarProps } from "@/components/dashboard/sidebar";
import { ReviewPrompt } from "@/components/dashboard/review-prompt";
import { isV3WelcomeReplay, shouldShowV3Welcome } from "@/components/dashboard/util.v3-welcome";
import { V3WelcomeDialog } from "@/components/dashboard/v3-welcome-dialog";
import { WelcomeOverlay } from "@/components/dashboard/welcome-overlay";
import { getMcpEndpoint } from "@/lib/agent-connections/mcp-endpoint";
import { getNativeAppContext } from "@/lib/native/app-context.server";
import { nativeSessionKey } from "@/lib/native/session-key.server";
import { type OnlinePaymentsStep, getSetupProgressCounts } from "@/lib/dashboard/setup-progress";
import { parseAiDataConsents } from "@louez/api/contracts/ai-data-consent";
import { isStorefrontPublic } from "@louez/api/platform/links";
import { canTakeOnlinePayments } from "@louez/payments/collector";
import { getMarketplaceListingUrl } from "@/lib/marketplace-listing-url.server";
import { getIntendedReservationMode } from "@/lib/reservation-mode";
import { DashboardSaveShortcut } from "@/components/shared/dashboard-save-shortcut";
import { KeyboardShortcutsProvider } from "@/components/shared/keyboard-shortcuts-provider";
import { WhatsNewProvider } from "@/components/shared/whats-new-provider";

import { getAiCreditsInfo, hasEverUsedAiCredits, microToCredits } from "@/lib/ai/advisor/credits";
import { aiDataProviderOf } from "@/lib/ai/data-consent";
import { isAiImageEnhanceEnabled } from "@/lib/ai/image/credits";
import { isAIChatConfigured } from "@/lib/ai/provider";
import { auth } from "@/lib/auth";
import { getBillingAccess } from "@/lib/billing/billing-access";
import { legacyBillingApplies } from "@/lib/billing/policy";
import { isSelfHosted } from "@/lib/hosting";
import { getActiveStoreTitleMetadata } from "@/lib/instance-branding";
import { parseKeyboardShortcutOverrides } from "@/lib/keyboard-shortcuts";
import { getStoreLimits, getStorePlan } from "@/lib/plan-limits";
import { areAiCreditsEnabled } from "@/lib/plans";
import { isElectronicInvoicingEnabled } from "@/lib/invoicing/feature";
import { isCurrentUserPlatformAdmin } from "@/lib/platform-admin";
import { getDemoDashboardContext } from "@/lib/demo/demo-dashboard";
import { getCurrentStore, getUserStores } from "@/lib/store-context";
import { redirectIfPasswordChangeRequired } from "@/lib/password-change";
import { getCurrentPlanSlug } from "@/lib/stripe/subscriptions";
import { REEENT_SIGNUP_ORIGIN } from "@/lib/utils/signup-origin";
import { LOGIN_CALLBACK_PATH_HEADER } from "@/lib/utils/util.url";
import { parseWhatsNewProgress } from "@/lib/whats-new.progress";

import { DashboardSidebarDataProvider } from "@/contexts/dashboard-sidebar-data-context";
import { StoreProvider } from "@/contexts/store-context";
import { StoreShareProvider } from "@/contexts/store-share-context";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

/**
 * Tabs carry the active store's name (`Reservations | <store>`). Without an onboarded
 * store the layout redirects, and the root title stays.
 */
export async function generateMetadata(): Promise<Metadata> {
  const title = getActiveStoreTitleMetadata(await getCurrentStore());
  return title ? { title } : {};
}

/** Total balance under which the sidebar shows its low-credit marker. */
const LOW_AI_CREDITS_THRESHOLD = 5;

/**
 * Wallet state for the sidebar entry. The paid credit layer is cloud-only, so
 * self-hosted deployments never pay for the query — nor get the nav entry.
 */
const getSidebarAiCredits = async (
  storeId: string,
): Promise<{ low: boolean; credits: number | null; hasUsedCredits: boolean } | null> => {
  if (!areAiCreditsEnabled()) return null;
  const [plan, hasUsedCredits] = await Promise.all([
    getStorePlan(storeId),
    hasEverUsedAiCredits(storeId),
  ]);
  const info = await getAiCreditsInfo(storeId, plan);
  const total =
    info.monthlyRemainingMicro === null
      ? null
      : microToCredits(info.monthlyRemainingMicro + info.prepaidBalanceMicro);
  return {
    low: total !== null && total < LOW_AI_CREDITS_THRESHOLD,
    credits: total,
    hasUsedCredits,
  };
};

export default async function DashboardMainLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();

  if (!session?.user?.id) {
    await redirectIfPasswordChangeRequired();
    redirect("/login");
  }

  // Get all user's stores
  const userStores = await getUserStores();

  // If no stores, redirect to onboarding
  if (userStores.length === 0) {
    redirect("/onboarding");
  }

  // Get current active store
  const store = await getCurrentStore();

  // If no store or onboarding not completed, redirect to onboarding
  if (!store || !store.onboardingCompleted) {
    redirect("/onboarding");
  }

  const settings = (store.settings as StoreSettings) || {};
  // A demo store (lib/demo) calls no paid model: its dashboard has no assistant.
  const demo = await getDemoDashboardContext(store);
  const showAIChat = isAIChatConfigured() && !demo;

  // Get current plan for the store
  const [
    planSlug,
    limits,
    isPlatformAdmin,
    userPreferences,
    aiCredits,
    marketplaceListingUrl,
    electronicInvoicingEnabled,
    legacyBillingEnabled,
    setupCounts,
    hasAgentConnection,
  ] = await Promise.all([
    getCurrentPlanSlug(store.id),
    getStoreLimits(store.id),
    isCurrentUserPlatformAdmin(),
    db.query.users.findFirst({
      columns: {
        createdAt: true,
        keyboardShortcuts: true,
        whatsNewProgress: true,
        dismissedNotices: true,
        aiDataConsents: true,
      },
      where: eq(users.id, session.user.id),
    }),
    getSidebarAiCredits(store.id),
    getMarketplaceListingUrl(store.id),
    isElectronicInvoicingEnabled(store.id),
    legacyBillingApplies(store.id, new Date()),
    getSetupProgressCounts(store.id),
    storeHasAgentConnection(store.id),
  ]);

  // Stores that want online payments get a setup step tracking the Stripe KYC
  // left pending during onboarding (see lib/reservation-mode.ts).
  const onlinePaymentsStep: OnlinePaymentsStep =
    getIntendedReservationMode(store) === "payment"
      ? canTakeOnlinePayments(store)
        ? "done"
        : "todo"
      : "hidden";
  const isFromReeent = store.signupOrigin === REEENT_SIGNUP_ORIGIN;
  const billingAccess = await getBillingAccess(store, isPlatformAdmin);
  // The setup list offers an AI assistant until one is connected. Hiding the
  // home's card does not take it out of the list: the list is the setup's
  // whole path, and it goes away on its own once the store is set up.
  const assistant = !store.demoVertical && !hasAgentConnection ? getMcpEndpoint() : null;
  const isDemo = Boolean(demo || store.demoVertical);
  // Inside the Louez app the app draws the tab bar; the page only feeds it.
  const { isNativeApp } = await getNativeAppContext();
  const replayV3Welcome = isV3WelcomeReplay(
    env.NEXT_PUBLIC_APP_URL,
    (await headers()).get(LOGIN_CALLBACK_PATH_HEADER),
    isDemo,
  );
  // The web's V3 tour stays out of the app: the app has its own first-launch
  // tour, and it loads every tab ahead of time, so each would open it again.
  const showV3Welcome =
    !isNativeApp && (replayV3Welcome || shouldShowV3Welcome(userPreferences, isDemo));
  // The sidebar's content, which the Menu page (/dashboard/menu) lists too.
  const sidebarData: DashboardSidebarProps = {
    planSlug,
    stores: userStores,
    currentStoreId: store.id,
    storeSlug: store.slug,
    userId: session.user.id,
    userEmail: session.user.email || "",
    userImage: session.user.image,
    isPlatformAdmin,
    aiCredits,
    marketplaceListingUrl,
    isFromReeent,
    setup: {
      counts: setupCounts,
      isOnline: isStorefrontPublic(store),
      onlinePaymentsStep,
      onlinePaymentsContext: isFromReeent ? "reeent" : "default",
      assistant,
    },
    reservationsPaused: billingAccess !== null && !billingAccess.policy.acceptsReservations,
  };

  // The app asks before a feature sends the user's data to an AI provider.
  const aiDataFeatures = aiDataConsentStateOf(
    parseAiDataConsents(userPreferences?.aiDataConsents),
    {
      assistant: showAIChat ? aiDataProviderOf("assistant") : null,
      "product-images":
        !demo && isAiImageEnhanceEnabled() ? aiDataProviderOf("product-images") : null,
    },
  );

  return (
    <KeyboardShortcutsProvider
      initialShortcuts={parseKeyboardShortcutOverrides(userPreferences?.keyboardShortcuts)}
    >
      <WhatsNewProvider initialProgress={parseWhatsNewProgress(userPreferences?.whatsNewProgress)}>
        <DashboardSaveShortcut />
        <DashboardThemeShortcut />
        <PreviousPathnameTracker />
        <StoreProvider
          role={store.role}
          storeId={store.id}
          currency={settings.currency || "EUR"}
          country={settings.country}
          storeSlug={store.slug}
          storeName={store.name}
          timezone={settings.timezone}
          durationRounding={settings.durationRounding}
        >
          <StoreShareProvider
            storeSlug={store.slug}
            storeName={store.name}
            isFromReeent={isFromReeent}
            listingUrl={marketplaceListingUrl}
            logoUrl={store.logoUrl}
            accentColor={store.theme?.primaryColor ?? null}
          >
            <ReservationPollingProvider interval={30000}>
              {isNativeApp ? (
                <NativeDashboardBridge
                  userId={session.user.id}
                  sessionKey={nativeSessionKey(session.sessionId)}
                  multiStore={userStores.length > 1}
                />
              ) : null}
              <div
                className={
                  demo
                    ? // The demo bar (h-10) sits above everything: the fixed sidebar starts below it.
                      "dashboard relative flex flex-col max-md:min-h-svh md:h-svh md:overflow-hidden [&_[data-slot=sidebar-container]]:top-10 [&_[data-slot=sidebar-container]]:h-[calc(100svh-2.5rem)]"
                    : // On a phone the document scrolls, not a box inside it:
                      // Safari's floating toolbar (iOS 26) only lets the page
                      // run on under itself when the page is the document. A
                      // full-height box ends at the toolbar's top edge and
                      // leaves a blank band below the tab bar.
                      "dashboard relative max-md:min-h-svh md:h-svh md:overflow-hidden"
                }
              >
                {demo ? (
                  <DemoBanner
                    storefrontUrl={demo.storefrontUrl}
                    signupUrl={demo.signupUrl}
                    hoursLeft={demo.hoursLeft}
                  />
                ) : null}
                <AiDataConsentProvider required={isNativeApp} initialFeatures={aiDataFeatures}>
                  <ChatDockProvider available={showAIChat}>
                    {/* The ground: flat stone carrying the nav and the frame, the
                  page a white sheet on it (globals.css, sky-ground). */}
                    <SidebarProvider
                      className={
                        demo
                          ? "sky-ground min-h-0 flex-1 md:overflow-hidden"
                          : "sky-ground min-h-0 md:h-full md:overflow-hidden"
                      }
                    >
                      <DashboardBreadcrumbsProvider>
                        <DashboardSidebarDataProvider value={sidebarData}>
                          <DashboardSidebar {...sidebarData} />
                          <DashboardContentFrame
                            trigger={<DashboardSidebarTrigger />}
                            breadcrumbs={<DashboardBreadcrumbs />}
                            actions={
                              <DashboardHeaderActions
                                showAIChat={showAIChat}
                                reservationLimits={limits.reservationsThisMonth}
                                isPlatformAdmin={isPlatformAdmin}
                                legacyBillingEnabled={legacyBillingEnabled}
                                billingPagesEnabled={billingAccess !== null}
                                electronicInvoicingEnabled={electronicInvoicingEnabled}
                              />
                            }
                            bottomBar={
                              isNativeApp ? null : (
                                <MobileTabBar reservationLimits={limits.reservationsThisMonth} />
                              )
                            }
                          >
                            {/* The card gate's banner; nothing outside service mode. */}
                            <Suspense fallback={null}>
                              <ReservationGateBanner storeId={store.id} role={store.role} />
                            </Suspense>
                            {children}
                          </DashboardContentFrame>
                          {/* The copilot, beside the page from md, a sheet on a phone. */}
                          {showAIChat && <ChatDock planSlug={planSlug} />}
                        </DashboardSidebarDataProvider>
                      </DashboardBreadcrumbsProvider>
                    </SidebarProvider>
                  </ChatDockProvider>
                </AiDataConsentProvider>
                {demo ? <DemoGuide storeId={store.id} steps={demo.steps} /> : null}
                {/* A demo visitor is not welcomed as a new owner. The welcome stands
                  outside the Suspense below: a sibling that suspends would hold it
                  back and let the dashboard show first. */}
                {demo ? null : (
                  <WelcomeOverlay
                    storeName={store.name}
                    firstName={session.user.name?.split(" ")[0] ?? ""}
                  />
                )}
                {showV3Welcome && (
                  <V3WelcomeDialog key={session.user.id} replay={replayV3Welcome} />
                )}
                <Suspense fallback={null}>
                  <SettingsSearchFocus />
                  {/* Self-hosted instances only: the cloud never asks. */}
                  {isSelfHosted() && !showV3Welcome && !isNativeApp && <ReviewPrompt />}
                </Suspense>
              </div>
            </ReservationPollingProvider>
          </StoreShareProvider>
        </StoreProvider>
      </WhatsNewProvider>
    </KeyboardShortcutsProvider>
  );
}
