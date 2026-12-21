"use client";

import Link from "next/link";

import { useTranslations } from "next-intl";

import { SidebarMenu } from "@louez/ui";
import { BillingLineIcon } from "@louez/ui/icons";

import { SidebarSetupChecklist } from "@/components/dashboard/setup/sidebar-setup-checklist";
import { GroupedListRow } from "@/components/dashboard/shared/grouped-list-row";
import { GroupedListSection } from "@/components/dashboard/shared/grouped-list-section";
import { useDashboardSidebarData } from "@/contexts/dashboard-sidebar-data-context";
import { BILLING_SETTINGS_PATH } from "@/lib/billing/billing-routes";

/**
 * What the sidebar's foot says about the store when it needs the owner: new
 * reservations paused by the card gate, and the setup list while the store is
 * new. Nothing once neither applies.
 */
export const MenuStoreStatusSection = () => {
  const t = useTranslations("dashboard.settings.billing.status");
  const { reservationsPaused, setup } = useDashboardSidebarData();

  return (
    <>
      {reservationsPaused && (
        <GroupedListSection label={t("blocked")}>
          <GroupedListRow
            render={<Link href={BILLING_SETTINGS_PATH} />}
            icon={BillingLineIcon}
            /* The sidebar's warning dot, as on the low AI credits. */
            trailing={<span aria-hidden className="bg-warning-ink size-2 shrink-0 corner-full" />}
            chevron
          >
            {t("blocked")}
          </GroupedListRow>
        </GroupedListSection>
      )}
      {/* The sidebar's own card (its sky, its ring, its list): a list of one,
          gone with the card once the store is set up. */}
      <SidebarMenu className="empty:hidden">
        <SidebarSetupChecklist
          counts={setup.counts}
          onlinePaymentsStep={setup.onlinePaymentsStep}
          onlinePaymentsContext={setup.onlinePaymentsContext}
          assistant={setup.assistant}
          isOnline={setup.isOnline}
        />
      </SidebarMenu>
    </>
  );
};
