"use client";
import { useStore } from "@/contexts/store-context";
import { useState, type ReactNode } from "react";
import { SidebarProvider } from "@louez/ui";
import { ChatDockProvider } from "@/components/dashboard/ai-chat/chat-dock-context";
import { DashboardBreadcrumbs } from "@/components/dashboard/dashboard-breadcrumbs";
import { DashboardBreadcrumbsProvider } from "@/components/dashboard/dashboard-breadcrumbs-context";
import { DashboardContentFrame } from "@/components/dashboard/dashboard-content-frame";
import { DashboardHeaderActions } from "@/components/dashboard/dashboard-header-actions";
import { DashboardLocalNavigationProvider } from "@/components/dashboard/dashboard-local-navigation";
import { DashboardSidebarTrigger } from "@/components/dashboard/dashboard-sidebar-trigger";
import { LagonThemeRoot } from "@/components/dashboard/lagon-theme-root";
import { MobileTabBar } from "@/components/dashboard/mobile-tab-bar";
import { DashboardSidebar } from "@/components/dashboard/sidebar";
import { KeyboardShortcutsProvider } from "@/components/shared/keyboard-shortcuts-provider";
import { WhatsNewContext } from "@/components/shared/whats-new-provider";
import { ReservationPollingContext } from "@/contexts/reservation-polling-context";
import { StoreShareProvider } from "@/contexts/store-share-context";
import { useStorefrontUrl } from "@/hooks/use-storefront-url";
import {
  DASHBOARD_SCENE_PAGES,
  getDashboardSceneExit,
  getDashboardScenePage,
  type DashboardSceneExit,
  type DashboardScenePage,
} from "./util.dashboard-scene-pages";

export type { DashboardSceneExit, DashboardScenePage };

// No changelog to read and nothing to mark as seen: a visitor has no account.
const READ_NEWS = {
  unseenIds: [],
  markSeen: () => undefined,
  isFeatureDismissed: () => true,
  dismissFeature: () => undefined,
};
// A demo store books without a plan limit.
const NO_LIMIT = {
  current: 0,
  limit: null,
  remaining: null,
  isAtLimit: false,
  isOverLimit: false,
  percentUsed: 0,
};

/**
 * The dashboard as an owner sees it, its real sidebar, header and phone tab
 * bar, around a demo page. Nothing in it leaves the scene: a link to one of
 * `pages` opens it with `onNavigate`, any other destination (another page,
 * the storefront, a creation form, an account menu entry) goes to `onLeave`.
 */
export const DashboardSceneFrame = ({
  page,
  pages = [page],
  pathname,
  pendingCount = 0,
  onNavigate,
  onLeave,
  breadcrumbs,
  children,
}: {
  page: DashboardScenePage;
  /** Sidebar entries the visitor can open; without `onLeave` the others are shown disabled. */
  pages?: DashboardScenePage[];
  /**
   * The dashboard path of a page deeper than a sidebar entry (`/dashboard/products/demo-city-bike`,
   * `/dashboard/settings/delivery`): the top bar then shows the real breadcrumb trail, fed by the
   * page's own `DashboardBreadcrumbLabel`.
   */
  pathname?: string;
  /** Requests waiting on the owner: the Réservations badge, the bell and the tab bar's. */
  pendingCount?: number;
  /** A page of `pages`, with the address followed (its query or reservation id). */
  onNavigate?: (page: DashboardScenePage, href: string) => void;
  /** Anything else the visitor asks for; nothing happens without it. */
  onLeave?: (exit: DashboardSceneExit) => void;
  breadcrumbs?: ReactNode;
  children: ReactNode;
}) => {
  const { storeId, storeName, storeSlug } = useStore();
  const [open, setOpen] = useState(true);
  const { getAbsoluteUrl } = useStorefrontUrl(storeSlug);
  const shown = pathname ?? DASHBOARD_SCENE_PAGES[page].href;
  const navigate = (href: string) => {
    const target = getDashboardScenePage(href);
    if (!target || !pages.includes(target)) {
      onLeave?.(getDashboardSceneExit(href, getAbsoluteUrl()));
      return;
    }
    onNavigate?.(target, href);
    // A new page opens at its top, as after a route change: the document on a phone, the
    // content box from md.
    window.scrollTo({ top: 0 });
    document.querySelector("[data-dashboard-content]")?.scrollTo({ top: 0 });
  };
  return (
    <KeyboardShortcutsProvider initialShortcuts={{}}>
      <WhatsNewContext value={READ_NEWS}>
        <ReservationPollingContext
          value={{
            pendingCount,
            pendingSupplierInvoices: 0,
            pendingReservations: [],
            isPolling: false,
            lastUpdated: null,
            refresh: async () => undefined,
          }}
        >
          <ChatDockProvider available={false}>
            <DashboardBreadcrumbsProvider pathname={shown}>
              <LagonThemeRoot />
              <DashboardLocalNavigationProvider
                value={{
                  pathname: shown,
                  availableHrefs: onLeave
                    ? undefined
                    : pages.map((key) => DASHBOARD_SCENE_PAGES[key].href),
                  onNavigate: navigate,
                }}
                // As the dashboard layout: from md the shell fills the screen and its page
                // scrolls inside; on a phone the document scrolls, under a sticky header.
                className="dashboard theme-lagon relative max-md:min-h-svh md:h-svh md:overflow-hidden"
              >
                <StoreShareProvider
                  storeSlug={storeSlug}
                  storeName={storeName}
                  isFromReeent={false}
                  listingUrl={null}
                >
                  <SidebarProvider
                    open={open}
                    onOpenChange={setOpen}
                    className="sky-ground min-h-0 md:h-full md:overflow-hidden"
                  >
                    <DashboardSidebar
                      stores={[
                        {
                          id: storeId,
                          name: storeName,
                          slug: storeSlug,
                          logoUrl: null,
                          onboardingCompleted: true,
                          role: "owner",
                        },
                      ]}
                      currentStoreId={storeId}
                      storeSlug={storeSlug}
                      userId={storeId}
                      userEmail={`hello@${storeSlug}.example`}
                      planSlug="ultra"
                      marketplaceListingUrl={null}
                      isFromReeent={false}
                      reservationsPaused={false}
                      setup={{
                        // An established store: the setup list has nothing left to show.
                        counts: {
                          activeProductCount: 12,
                          customerCount: 24,
                          totalReservations: 24,
                          completedReservations: 12,
                        },
                        isOnline: true,
                        onlinePaymentsStep: "done",
                        onlinePaymentsContext: "default",
                        assistant: null,
                      }}
                    />
                    <DashboardContentFrame
                      trigger={<DashboardSidebarTrigger />}
                      breadcrumbs={breadcrumbs ?? <DashboardBreadcrumbs />}
                      actions={
                        <DashboardHeaderActions showAIChat={false} reservationLimits={NO_LIMIT} />
                      }
                      bottomBar={<MobileTabBar reservationLimits={NO_LIMIT} />}
                    >
                      {children}
                    </DashboardContentFrame>
                  </SidebarProvider>
                </StoreShareProvider>
              </DashboardLocalNavigationProvider>
            </DashboardBreadcrumbsProvider>
          </ChatDockProvider>
        </ReservationPollingContext>
      </WhatsNewContext>
    </KeyboardShortcutsProvider>
  );
};
