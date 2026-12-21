"use client";

import { useTranslations } from "next-intl";

import { AI_DATA_FEATURES } from "@louez/api/contracts/ai-data-consent";
import { Switch } from "@louez/ui";

import { useAiDataConsent } from "@/components/dashboard/ai-consent/ai-data-consent-provider";
import {
  AI_DATA_FEATURE_KEYS,
  AI_DATA_PROVIDER_NAMES,
} from "@/components/dashboard/ai-consent/util.ai-data-consent";
import { GroupedListRow } from "@/components/dashboard/shared/grouped-list-row";
import { GroupedListSection } from "@/components/dashboard/shared/grouped-list-section";

/**
 * In the Louez app, the user's consent to send each feature's data to its AI
 * provider: given later from here (the same question as at first use), or
 * withdrawn. A browser asks nothing, so shows nothing.
 */
export const MenuAiDataSection = () => {
  const t = useTranslations("dashboard.aiDataConsent");
  const { required, features, request, decide, saving } = useAiDataConsent();
  const offered = AI_DATA_FEATURES.filter((feature) => features[feature]);
  if (!required || offered.length === 0) return null;

  return (
    <GroupedListSection title={t("menu.title")}>
      {offered.map((feature) => {
        const state = features[feature];
        if (!state) return null;
        const labelId = `menu-ai-data-${feature}`;
        return (
          <GroupedListRow
            key={feature}
            interactive={false}
            trailing={
              <Switch
                aria-labelledby={labelId}
                checked={state.granted}
                disabled={saving}
                onCheckedChange={(checked) => {
                  void (checked ? request(feature) : decide(feature, false));
                }}
              />
            }
          >
            <span id={labelId} className="flex min-w-0 flex-col">
              <span>{t(`${AI_DATA_FEATURE_KEYS[feature]}.label`)}</span>
              <span className="text-muted-foreground text-body-s font-regular">
                {t("menu.provider", { provider: AI_DATA_PROVIDER_NAMES[state.provider] })}
              </span>
            </span>
          </GroupedListRow>
        );
      })}
    </GroupedListSection>
  );
};
