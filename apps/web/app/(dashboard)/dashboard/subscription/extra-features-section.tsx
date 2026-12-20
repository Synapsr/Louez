import { getTranslations } from "next-intl/server";

import { GiftIcon } from "@louez/ui/icons";
import type { BooleanPlanFeature } from "@louez/types";

import { SettingsSection } from "@/components/dashboard/settings-section";

/** Each on/off plan feature, by its name under `plans.features`. */
const FEATURE_NAMES = {
  customDomain: "customDomain",
  analytics: "analytics",
  emailNotifications: "emailNotifications",
  prioritySupport: "prioritySupport",
  apiAccess: "apiAccess",
  whiteLabel: "whiteLabel",
  onlinePayment: "onlinePayment",
  customerPortal: "customerPortal",
  reviewBooster: "reviewBooster",
  reviewBoosterAutomation: "automatedReviews",
  aiAdvisor: "aiAssistant",
  aiPhone: "aiPhone",
  multiStoreDashboard: "multiStoreDashboard",
  phoneSupport: "phoneSupport",
  dedicatedManager: "dedicatedManager",
} as const satisfies Record<BooleanPlanFeature, string>;

/**
 * "Offert par Louez": the features the store has in addition to its plan
 * (StorePlan.extraFeatures). Nothing when it has none.
 */
export const ExtraFeaturesSection = async ({
  features,
}: {
  features: readonly BooleanPlanFeature[];
}) => {
  if (features.length === 0) return null;

  const t = await getTranslations("dashboard.settings.subscription");
  return (
    <SettingsSection title={t("extraFeatures.title")} description={t("extraFeatures.description")}>
      <ul className="space-y-s text-body-m font-medium">
        {features.map((feature) => (
          <li key={feature} className="flex items-center gap-m">
            <GiftIcon aria-hidden className="text-muted-foreground size-4 shrink-0" />
            <span className="min-w-0">{t(`plans.features.${FEATURE_NAMES[feature]}`)}</span>
          </li>
        ))}
      </ul>
    </SettingsSection>
  );
};
