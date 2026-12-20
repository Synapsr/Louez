"use client";

import Link from "next/link";

import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";
import { VisibilityGlassIcon } from "@louez/ui/icons/glass";

import { HomeEmptyState } from "@/components/dashboard/home/home-empty-state";

/**
 * « Se faire connaître » before the store can take a booking: on the page, no
 * card, the page's glass icon, why, and the way back. A client component: the
 * empty state takes the icon as a component, which a server page cannot pass.
 */
export const VisibilityNotReady = () => {
  const t = useTranslations("dashboard.visibility.notReady");

  return (
    <HomeEmptyState
      icon={VisibilityGlassIcon}
      title={t("title")}
      description={t("description")}
      action={<Button render={<Link href="/dashboard" />}>{t("action")}</Button>}
    />
  );
};
