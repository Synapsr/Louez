"use client";

import Link from "next/link";

import { useTranslations } from "next-intl";

import { ShieldCheckIcon } from "@louez/ui/icons";

import { GroupedListRow } from "@/components/dashboard/shared/grouped-list-row";

/**
 * The privacy policy, one tap from the Menu: the App Store and Google Play
 * want it reachable at any time once signed in to the app. A plain link: the
 * app opens its legal pages in place, in this tab (NATIVE_APP_PAGE_ROOTS in
 * lib/native/protocol.ts), and the page's "Back" returns to the Menu.
 */
export const MenuPrivacyPolicyRow = () => {
  const t = useTranslations("legalPages.privacy");

  return (
    <GroupedListRow render={<Link href="/privacy" />} icon={ShieldCheckIcon} chevron>
      {t("title")}
    </GroupedListRow>
  );
};
