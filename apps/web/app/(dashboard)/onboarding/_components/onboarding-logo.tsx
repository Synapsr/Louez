"use client";

import { useLocale, useTranslations } from "next-intl";

import { useInstanceConfig } from "@/components/instance-provider";
import { LouezLockup } from "@/components/shared/louez-lockup";
import { useNativeApp } from "@/hooks/use-native-app";

/**
 * The onboarding's logo opens louez.io, for people who signed up before seeing
 * what Louez is. In a new tab, so the setup stays where it was.
 *
 * Plain on a self-hosted instance, which is not louez.io's, and in the mobile
 * app, which does not lead to the site's prices.
 */
export const OnboardingLogo = () => {
  const locale = useLocale();
  const t = useTranslations("dashboard.aiChat");
  const { billingEnabled } = useInstanceConfig();
  const { isNativeApp } = useNativeApp();

  if (!billingEnabled || isNativeApp) return <LouezLockup />;

  return (
    <a
      href={`https://louez.io/${locale}`}
      target="_blank"
      rel="noopener"
      aria-label={`Louez.io (${t("opensInNewTab")})`}
      className="focus-visible:ring-ring corner-s outline-none focus-visible:ring-2 focus-visible:ring-offset-4 focus-visible:ring-offset-background"
    >
      <LouezLockup />
    </a>
  );
};
