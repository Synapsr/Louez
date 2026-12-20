"use client";

import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { PageHeader, PageHeaderTitle } from "@louez/ui/components/page-header";

import { buildNavigationItems } from "@/components/dashboard/dashboard-navigation.constants";
import { PlanBadge } from "@/components/dashboard/plan-badge";
import {
  groupNavigationItemsForMenu,
  toNavigationAiCredits,
} from "@/components/dashboard/util.navigation-menu";
import { useDashboardSidebarData } from "@/contexts/dashboard-sidebar-data-context";
import { useReservationPolling } from "@/contexts/reservation-polling-context";
import { aiCreditsQueries } from "@/lib/queries/ai-credits.queries";

import { MenuAccountSection } from "./menu-account-section";
import { MenuAiDataSection } from "./menu-ai-data-section";
import { MenuNavigationSection } from "./menu-navigation-section";
import { MenuSignOutSection } from "./menu-sign-out-section";
import { MenuStoreSection } from "./menu-store-section";
import { MenuStoreStatusSection } from "./menu-store-status-section";

/**
 * Everything the sidebar holds, as a list a phone can use: the store, what
 * needs the owner, the sidebar's places in groups, the account, signing out.
 * It reads the sidebar's own data and entries (dashboard-navigation.constants),
 * so a place added to the sidebar shows up here too.
 */
export const DashboardMenu = () => {
  const t = useTranslations("dashboard.navigation");
  const { planSlug, aiCredits = null } = useDashboardSidebarData();
  // The same live counts as the sidebar: requests waiting, the AI wallet.
  const { pendingCount } = useReservationPolling();
  const balanceQuery = useQuery({
    ...aiCreditsQueries.balance(),
    enabled: aiCredits !== null,
  });
  const navigationGroups = groupNavigationItemsForMenu(
    buildNavigationItems(toNavigationAiCredits(balanceQuery.data, aiCredits), pendingCount),
  );

  return (
    <div className="mx-auto w-full max-w-xl space-y-xxl">
      <PageHeader>
        <PageHeaderTitle>{t("menu")}</PageHeaderTitle>
        <PlanBadge planSlug={planSlug} />
      </PageHeader>
      <MenuStoreSection />
      <MenuStoreStatusSection />
      {navigationGroups.map(({ group, items }) => (
        <MenuNavigationSection key={group} group={group} items={items} />
      ))}
      <MenuAccountSection />
      <MenuAiDataSection />
      <MenuSignOutSection />
    </div>
  );
};
