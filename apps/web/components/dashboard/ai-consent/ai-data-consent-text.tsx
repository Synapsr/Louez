"use client";

import Link from "next/link";

import { useTranslations } from "next-intl";

import type { AiDataFeature, AiDataProvider } from "@louez/api/contracts/ai-data-consent";

import { AI_DATA_FEATURE_KEYS, AI_DATA_PROVIDER_NAMES } from "./util.ai-data-consent";

/**
 * What a feature sends, to whom and why, before the user agrees: the same
 * words in the chat's card and in the photo's dialog.
 */
export const AiDataConsentText = ({
  feature,
  provider,
}: {
  feature: AiDataFeature;
  provider: AiDataProvider;
}) => {
  const t = useTranslations("dashboard.aiDataConsent");
  const key = AI_DATA_FEATURE_KEYS[feature];
  return (
    <>
      <p>{t(`${key}.description`, { provider: AI_DATA_PROVIDER_NAMES[provider] })}</p>
      <p>
        {t("notice")}{" "}
        <Link href="/privacy" className="underline underline-offset-2">
          {t("privacy")}
        </Link>
      </p>
    </>
  );
};
