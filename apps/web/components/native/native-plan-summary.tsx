import { getTranslations } from "next-intl/server";

import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";
import { getStorePlan } from "@/lib/plan-limits";

import { PlanManagedOutsideNotice } from "./plan-managed-outside-notice";

/**
 * The plan page inside the Louez app (lib/native/purchases.ts): the store's
 * plan, and nothing to choose or buy.
 */
export const NativePlanSummary = async ({ storeId }: { storeId: string }) => {
  const [plan, t] = await Promise.all([
    getStorePlan(storeId),
    getTranslations("dashboard.settings.subscription"),
  ]);
  return (
    <>
      <SettingsSection>
        <SettingsRow
          layout="inline"
          label={t("currentPlanBadge")}
          control={<span className="text-body-m font-medium">{plan.name}</span>}
        />
      </SettingsSection>
      <PlanManagedOutsideNotice />
    </>
  );
};
