"use client";

import Link from "next/link";

import { useLocale, useTranslations } from "next-intl";

import { useInstanceConfig } from "@/components/instance-provider";
import { privacyPolicyHref } from "@/lib/legal/privacy-policy";
import type { AiDataFeature, AiDataProvider } from "@louez/api/contracts/ai-data-consent";

import { AI_DATA_FEATURE_KEYS, AI_DATA_PROVIDER_NAMES } from "./util.ai-data-consent";

/**
 * What a feature sends, to whom and why, before the user agrees: the same
 * words in the chat's card and in the photo's dialog. The policy opens beside
 * them (in the app, its in-app browser), so the choice is still there after.
 */
export const AiDataConsentText = ({
  feature,
  provider,
}: {
  feature: AiDataFeature;
  provider: AiDataProvider;
}) => {
  const t = useTranslations("dashboard.aiDataConsent");
  const locale = useLocale();
  const { standalone } = useInstanceConfig();
  const key = AI_DATA_FEATURE_KEYS[feature];
  return (
    <>
      <p>{t(`${key}.description`, { provider: AI_DATA_PROVIDER_NAMES[provider] })}</p>
      <p>
        {t("notice")}{" "}
        <Link
          href={privacyPolicyHref({ standalone, locale })}
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-2"
        >
          {t("privacy")}
        </Link>
      </p>
    </>
  );
};
