import { getTranslations } from "next-intl/server";

import { SettingsLayoutFrame } from "@/components/dashboard/settings-layout-frame";
import { SettingsNav } from "@/components/dashboard/settings-nav";
import { StoreSettingsAccess } from "@/components/dashboard/store-settings-access";
import { getBillingAccess } from "@/lib/billing/billing-access";
import { legacyBillingApplies } from "@/lib/billing/policy";
import { isElectronicInvoicingEnabled } from "@/lib/invoicing/feature";
import { isCurrentUserPlatformAdmin } from "@/lib/platform-admin";
import { getCurrentStore } from "@/lib/store-context";

import { getUnfinishedSettingsSetups } from "./unfinished-setups";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const t = await getTranslations("dashboard.settings");
  const isPlatformAdmin = await isCurrentUserPlatformAdmin();
  const store = await getCurrentStore();
  const electronicInvoicingEnabled = store ? await isElectronicInvoicingEnabled(store.id) : false;
  const billingAccess = store ? await getBillingAccess(store, isPlatformAdmin) : null;
  const legacyBillingEnabled = store ? await legacyBillingApplies(store.id, new Date()) : false;
  const unfinishedSetups = store
    ? await getUnfinishedSettingsSetups({
        storeId: store.id,
        reviewBoosterSettings: store.reviewBoosterSettings,
        electronicInvoicingEnabled,
      })
    : [];

  return (
    <SettingsLayoutFrame
      title={t("title")}
      nav={
        <SettingsNav
          isPlatformAdmin={isPlatformAdmin}
          legacyBillingEnabled={legacyBillingEnabled}
          billingPagesEnabled={billingAccess !== null}
          electronicInvoicingEnabled={electronicInvoicingEnabled}
          unfinishedSetups={unfinishedSetups}
        />
      }
    >
      <StoreSettingsAccess>{children}</StoreSettingsAccess>
    </SettingsLayoutFrame>
  );
}
