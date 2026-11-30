"use client";

import { useId, useState, type ComponentType, type ReactNode } from "react";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

import { useQuery } from "@tanstack/react-query";

import { Lock, PackagePlus, Plus, Share2, UserPlus } from "lucide-react";
import { useTranslations } from "next-intl";

import { Sheet, SheetContent, SheetTitle, useSidebar } from "@louez/ui";
import {
  CustomersGlassIcon,
  HomeGlassIcon,
  MenuGlassIcon,
  ReservationsGlassIcon,
} from "@louez/ui/icons/glass";
import { cn } from "@louez/utils";

import { aiCreditsAlert } from "@/components/dashboard/ai-credits/util.ai-credits";
import { RESERVATIONS_NAV_HREF } from "@/components/dashboard/util.navigation-active";
import { UpgradeModal } from "@/components/dashboard/upgrade-modal";
import { useReservationPolling } from "@/contexts/reservation-polling-context";
import { useStoreShare } from "@/contexts/store-share-context";
import { useSaveBarVisible } from "@/hooks/use-save-bar";
import { useMobileTabBarHidden } from "@/hooks/use-mobile-tab-bar-hidden";
import { aiCreditsQueries } from "@/lib/queries/ai-credits.queries";

import type { LimitStatus } from "@/lib/plan-limits";

/**
 * The phone's version of the sidebar: the three places one goes back to all
 * day, the create button, and "Menu" for the rest. "Menu" opens the sidebar
 * itself (as a bottom sheet), so every entry, badge and nudge it carries stays
 * one tap away without a second copy to keep in sync.
 *
 * It is hidden from `md` up with CSS rather than `useIsMobile`, so the first
 * paint is already right. The `data-mobile-tabbar` attribute switches on
 * `--dashboard-tabbar-h` (globals.css), which the fixed bottom bars of the
 * dashboard use to sit above it.
 */

const TABS = [
  { key: "home", href: "/dashboard", icon: HomeGlassIcon },
  {
    key: "reservations",
    href: "/dashboard/reservations",
    // Always the list, like the sidebar entry (see RESERVATIONS_NAV_HREF).
    opens: RESERVATIONS_NAV_HREF,
    icon: ReservationsGlassIcon,
  },
  { key: "customers", href: "/dashboard/customers", icon: CustomersGlassIcon },
] as const;

/** The address a tab opens: its path, or the view of it the tab stands for. */
const tabLinkHref = (tab: (typeof TABS)[number]) => ("opens" in tab ? tab.opens : tab.href);

const isActivePath = (pathname: string, href: string) =>
  href === "/dashboard"
    ? pathname === "/dashboard"
    : pathname === href || pathname.startsWith(`${href}/`);

/**
 * Each tab speaks the desktop sidebar's language: the glass icon sits in its
 * muted tone at rest and lights up when the tab is yours (same `--nav-icon-*`
 * tokens and contact shadow), and the active tab is the sidebar's raised white
 * card — here one card that glides between tabs.
 */
const tabClassName = cn(
  "relative z-10 flex h-full min-w-0 flex-col items-center justify-center gap-1 rounded-[14px] outline-hidden",
  "focus-visible:ring-sidebar-ring focus-visible:ring-2",
  "transition-transform duration-200 ease-lagon motion-safe:active:scale-[0.94]",
  "[--nc-gradient-1-color-1:var(--nav-icon-rest-1)] [--nc-gradient-1-color-2:var(--nav-icon-rest-2)] [--nc-gradient-2-color-1:var(--nav-pane-1)] [--nc-gradient-2-color-2:var(--nav-pane-2)]",
  "aria-[current=page]:[--nc-gradient-1-color-1:var(--nav-icon-lit-1)] aria-[current=page]:[--nc-gradient-1-color-2:var(--nav-icon-lit-2)] aria-[current=page]:[--nc-gradient-2-color-2:var(--nav-pane-lit-2)]",
  "data-active:[--nc-gradient-1-color-1:var(--nav-icon-lit-1)] data-active:[--nc-gradient-1-color-2:var(--nav-icon-lit-2)] data-active:[--nc-gradient-2-color-2:var(--nav-pane-lit-2)]",
  "[&_svg]:drop-shadow-[0_1px_1.5px_rgb(27_44_122/0.18)]",
);

/**
 * Nucleo Glass icons name their gradients, masks and filters with fixed ids
 * unless given a `uniqueId`. A second copy of the same icon elsewhere on the
 * page (an empty state, a hidden sidebar) then answers `url(#…)` first, and
 * Safari paints nothing. Each tab icon gets ids of its own.
 */
const TabIcon = ({
  icon: Icon,
}: {
  icon: ComponentType<{ className?: string; uniqueId?: string }>;
}) => {
  const uniqueId = useId().replace(/:/g, "");
  return <Icon uniqueId={`tab${uniqueId}`} className="size-[22px] shrink-0" />;
};

const TabLabel = ({ active, children }: { active: boolean; children: ReactNode }) => (
  <span
    className={cn(
      "max-w-full truncate text-[10.5px] leading-none tracking-[-0.01em] transition-colors duration-200",
      active ? "text-sidebar-accent-foreground font-semibold" : "text-sidebar-primary/75 font-medium",
    )}
  >
    {children}
  </span>
);

/** Grid column of each slot (the + sits in column 2). */
const SLOT_INDEX = { home: 0, reservations: 1, customers: 3, menu: 4 } as const;

export const MobileTabBar = ({
  reservationLimits,
  planSlug,
}: {
  reservationLimits: LimitStatus;
  planSlug: string;
}) => {
  const t = useTranslations("dashboard");
  const pathname = usePathname();
  const router = useRouter();
  const { openMobile, setOpenMobile } = useSidebar();
  const { pendingCount } = useReservationPolling();
  const share = useStoreShare();
  const [createOpen, setCreateOpen] = useState(false);
  // Unsaved changes are saved or dropped before going elsewhere: the save bar
  // takes the island's place instead of piling on top of it.
  // A page whose own action bar is the useful one hides the island the same way.
  const pageHidesTabBar = useMobileTabBarHidden();
  const saveBarVisible = useSaveBarVisible() || pageHidesTabBar;
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const isAtReservationLimit = reservationLimits.isAtLimit;
  // The sidebar's "credits running low" dot, relayed on Menu (which opens it).
  const creditsAlert = aiCreditsAlert(useQuery(aiCreditsQueries.balance()).data) !== null;

  // Any page that is not one of the three tabs lives in "Menu": lighting it
  // up tells you where you are now that there is no breadcrumb of tabs.
  const onTab = TABS.some((tab) => isActivePath(pathname, tab.href));
  const menuActive = openMobile || !onTab;
  const activeKey = menuActive
    ? "menu"
    : (TABS.find((tab) => isActivePath(pathname, tab.href))?.key ?? "home");
  const activeIndex = SLOT_INDEX[activeKey];

  const handleCreateReservation = () => {
    setCreateOpen(false);
    if (isAtReservationLimit) {
      setShowUpgradeModal(true);
      return;
    }
    router.push("/dashboard/reservations/new?source=dashboard_header");
  };

  const createItem =
    "flex min-h-12 w-full items-center gap-3 rounded-xl bg-background px-3.5 text-left text-sm font-medium shadow-raised outline-hidden transition-colors focus-visible:ring-ring/40 focus-visible:ring-[3px] active:bg-accent [&>svg]:size-5 [&>svg]:shrink-0 [&>svg]:text-muted-foreground";

  return (
    <>
      {/* A floating island: the page scrolls on under it and fades out at its
          foot. The + sits in a notch cut into the island's top edge. */}
      <nav
        // Without the attribute `--dashboard-tabbar-h` falls back to 0, so the
        // save bar and the page's bottom padding drop to the screen's edge.
        data-mobile-tabbar={saveBarVisible ? undefined : ""}
        hidden={saveBarVisible}
        aria-label={t("navigation.menu")}
        className="pointer-events-none absolute inset-x-0 bottom-0 z-30 flex h-(--dashboard-tabbar-h) items-end px-3 pb-[max(env(safe-area-inset-bottom,0px),10px)] md:hidden"
      >
        <span
          aria-hidden
          className="from-background via-background/90 absolute inset-x-0 bottom-0 h-full bg-linear-to-t via-55% to-transparent"
        />
        <div className="pointer-events-auto relative h-16 w-full">
          {/* The island's ground: the sidebar's blue, notched for the +. The
              shadow is a drop-shadow on a wrapper so it follows the notch. */}
          <div
            aria-hidden
            className="absolute inset-0 [filter:drop-shadow(0_12px_22px_rgb(27_44_122/0.18))_drop-shadow(0_1px_1.5px_rgb(27_44_122/0.12))] dark:[filter:drop-shadow(0_12px_22px_rgb(0_0_0/0.5))_drop-shadow(0_0_0.5px_rgb(255_255_255/0.25))]"
          >
            <div className="bg-sidebar size-full rounded-[24px] shadow-[inset_0_1px_0_--theme(--color-white/75%)] [mask-image:radial-gradient(circle_34px_at_50%_6px,transparent_33.5px,#000_34px)] [-webkit-mask-image:radial-gradient(circle_34px_at_50%_6px,transparent_33.5px,#000_34px)] dark:shadow-[inset_0_1px_0_--theme(--color-white/8%)]" />
          </div>

          <div className="relative grid h-full grid-cols-5 items-stretch px-1.5 py-1.5">
            {/* The desktop's active row: one raised white card gliding to the
                current tab. */}
            <span aria-hidden className="pointer-events-none absolute inset-1.5">
              <span
                className="ease-lagon absolute inset-y-0 left-0 w-1/5 px-0.5 transition-transform duration-300 motion-reduce:transition-none"
                style={{ transform: `translateX(${activeIndex * 100}%)` }}
              >
                <span className="bg-background shadow-raised block size-full rounded-[18px]" />
              </span>
            </span>

            {TABS.slice(0, 2).map((tab) => {
              const active = activeKey === tab.key;
              return (
                <Link
                  key={tab.key}
                  href={tabLinkHref(tab)}
                  aria-current={isActivePath(pathname, tab.href) ? "page" : undefined}
                  data-active={active || undefined}
                  className={tabClassName}
                >
                  <span className="relative">
                    <TabIcon icon={tab.icon} />
                    {tab.key === "reservations" && pendingCount > 0 && (
                      <span className="bg-notification text-notification-foreground absolute -top-1.5 left-[calc(100%-7px)] flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] leading-none font-semibold tabular-nums">
                        {pendingCount}
                        <span className="sr-only">
                          {t("sidebar.pendingRequests", { count: pendingCount })}
                        </span>
                      </span>
                    )}
                  </span>
                  <TabLabel active={active}>{t(`navigation.${tab.key}`)}</TabLabel>
                </Link>
              );
            })}

            {/* The notch's column: the + floats above it. */}
            <span aria-hidden />

            {TABS.slice(2).map((tab) => {
              const active = activeKey === tab.key;
              return (
                <Link
                  key={tab.key}
                  href={tabLinkHref(tab)}
                  aria-current={isActivePath(pathname, tab.href) ? "page" : undefined}
                  data-active={active || undefined}
                  className={tabClassName}
                >
                  <TabIcon icon={tab.icon} />
                  <TabLabel active={active}>{t(`navigation.${tab.key}`)}</TabLabel>
                </Link>
              );
            })}

            <button
              type="button"
              aria-haspopup="dialog"
              aria-expanded={openMobile}
              data-active={menuActive || undefined}
              onClick={() => setOpenMobile(true)}
              className={tabClassName}
            >
              <span className="relative">
                <TabIcon icon={MenuGlassIcon} />
                {creditsAlert && (
                  <span
                    aria-hidden
                    className="bg-notification absolute -top-0.5 -right-0.5 size-2 rounded-full"
                  />
                )}
              </span>
              <TabLabel active={menuActive}>{t("navigation.menu")}</TabLabel>
              {creditsAlert && <span className="sr-only">{t("sidebar.aiCreditsLow")}</span>}
            </button>
          </div>

          {/* The notch is filled with the page's ground, so the page never
              shows through around the +: it reads as a clean cut-out. */}
          <span
            aria-hidden
            className="bg-background absolute -top-[27px] left-1/2 size-[68px] -translate-x-1/2 rounded-full"
          />

          {/* The desktop "Nouvelle réservation" button, as a gem resting in
              the notch: an opaque blue lit from the top, plus a glow. */}
          <button
            type="button"
            aria-label={t("headerMenu.create")}
            aria-haspopup="dialog"
            aria-expanded={createOpen}
            onClick={() => setCreateOpen(true)}
            className="bg-primary from-white/16 to-transparent text-primary-foreground focus-visible:ring-ring/40 ease-lagon absolute -top-5 left-1/2 flex size-[54px] -translate-x-1/2 items-center justify-center rounded-full bg-linear-to-b shadow-[inset_0_1px_0_--theme(--color-white/35%),inset_0_-2px_6px_--theme(--color-black/12%),0_10px_22px_-6px_color-mix(in_srgb,var(--color-primary)_70%,transparent),0_2px_4px_--theme(--color-black/12%)] outline-hidden transition-transform duration-200 focus-visible:ring-[3px] motion-safe:active:scale-[0.92]"
          >
            <Plus
              className={cn(
                "ease-lagon size-6 drop-shadow-[0_1px_1px_rgb(0_0_0/0.15)] transition-transform duration-300",
                createOpen && "rotate-45",
              )}
              strokeWidth={2.4}
            />
          </button>
        </div>
      </nav>

      {/* The ⌄ menu of the desktop "Nouvelle réservation" button, same entries
          in the same order, as a sheet a thumb can reach. */}
      <Sheet open={createOpen} onOpenChange={setCreateOpen}>
        <SheetContent
          side="bottom"
          showCloseButton={false}
          className="bg-sidebar rounded-t-3xl border-t-0 px-3 pt-2 pb-[calc(env(safe-area-inset-bottom,0px)+--spacing(6))] md:hidden"
        >
          <span aria-hidden className="bg-border mx-auto mb-2.5 h-1.5 w-9 rounded-full" />
          <SheetTitle className="px-1.5 pb-2 text-sm font-bold">{t("headerMenu.create")}</SheetTitle>
          <div className="grid gap-1">
            <button
              type="button"
              onClick={handleCreateReservation}
              className={cn(
                createItem,
                !isAtReservationLimit &&
                  "from-primary/90 to-primary text-primary-foreground active:from-primary active:to-primary bg-linear-to-b font-bold [&>svg]:text-primary-foreground",
              )}
            >
              {isAtReservationLimit ? <Lock /> : <Plus />}
              {t("sidebar.newReservation")}
            </button>
            <Link
              href="/dashboard/products/new"
              onClick={() => setCreateOpen(false)}
              className={createItem}
            >
              <PackagePlus />
              {t("headerMenu.newProduct")}
            </Link>
            <Link
              href="/dashboard/customers/new"
              onClick={() => setCreateOpen(false)}
              className={createItem}
            >
              <UserPlus />
              {t("headerMenu.newCustomer")}
            </Link>
            {share.url && (
              <>
                <span aria-hidden className="bg-border mx-2 my-1 h-px" />
                <button
                  type="button"
                  onClick={() => {
                    setCreateOpen(false);
                    share.open();
                  }}
                  className={createItem}
                >
                  <Share2 />
                  {t("headerMenu.shareStore")}
                </button>
              </>
            )}
          </div>
        </SheetContent>
      </Sheet>

      <UpgradeModal
        open={showUpgradeModal}
        onOpenChange={setShowUpgradeModal}
        limitType="reservations"
        currentCount={reservationLimits.current}
        limit={reservationLimits.limit || 10}
        currentPlan={planSlug}
      />
    </>
  );
};
