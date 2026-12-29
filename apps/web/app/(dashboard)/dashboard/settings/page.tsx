import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";

import { instanceStoreRegions } from "@louez/api/services/store-regions";
import { countUpcomingReservations } from "@louez/api/services/store-timezone";
import { db } from "@louez/db";

import { SettingsPageShell } from "@/components/dashboard/settings-page-shell";
import { getCurrentStore } from "@/lib/store-context";

import { CompanySettingsForm } from "./company-settings-form";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export default async function CompanySettingsPage() {
  const store = await getCurrentStore();

  if (!store) {
    redirect("/onboarding");
  }

  const [t, upcomingReservationCount] = await Promise.all([
    getTranslations("dashboard.settings"),
    countUpcomingReservations(db, store.id),
  ]);

  return (
    <SettingsPageShell title={t("company")} description={t("companySettings.description")}>
      <CompanySettingsForm
        settings={store.settings}
        storeAddress={store.address}
        regions={instanceStoreRegions()}
        upcomingReservationCount={upcomingReservationCount}
      />
    </SettingsPageShell>
  );
}
