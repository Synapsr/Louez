"use client";

import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

import { Skeleton } from "@louez/ui";
import { PageHeaderSkeleton } from "@louez/ui/components/page-header";

import { DashboardHomeSkeleton } from "@/components/dashboard/home/dashboard-home-skeleton";
import { SettingsLayoutFrame } from "@/components/dashboard/settings-layout-frame";
import { SETTINGS_ROOT_HREF } from "@/components/dashboard/settings-navigation.constants";
import { SettingsPageSkeleton } from "@/components/dashboard/shared/page-skeletons";

const range = (count: number) => Array.from({ length: count }, (_, index) => index);

/** The settings' menu while it loads: the search, then its groups of pages. */
const SettingsNavSkeleton = () => (
  <div className="space-y-xxl">
    <Skeleton className="h-9 w-full corner-full" />
    {[4, 8, 3].map((items, group) => (
      <div key={group} className="space-y-m">
        <div className="flex h-6 items-center gap-m px-m">
          <Skeleton className="size-4.5" />
          <Skeleton className="h-4 w-20" />
        </div>
        <div className="space-y-xxs">
          {range(items).map((item) => (
            <div key={item} className="flex h-9 items-center ps-[calc(var(--space-xxl)*1.25)]">
              <Skeleton className={["h-4 w-28", "h-4 w-24", "h-4 w-32"][item % 3]} />
            </div>
          ))}
        </div>
      </div>
    ))}
  </div>
);

/**
 * The dashboard's loading screen for the pages that have none of their own
 * below it, picked by where the navigation goes: the home; the settings,
 * whose frame waits on its own data (their menu and a page); any other page,
 * its head.
 */
export const DashboardLoading = () => <DashboardLoadingFor pathname={usePathname()} />;

/** The same, for a given path (the dev gallery shows each). */
export const DashboardLoadingFor = ({ pathname }: { pathname: string }) => {
  const t = useTranslations("dashboard.settings");

  if (pathname === "/dashboard") return <DashboardHomeSkeleton />;

  if (pathname === SETTINGS_ROOT_HREF || pathname.startsWith(`${SETTINGS_ROOT_HREF}/`)) {
    return (
      <SettingsLayoutFrame title={t("title")} nav={<SettingsNavSkeleton />}>
        <SettingsPageSkeleton />
      </SettingsLayoutFrame>
    );
  }

  return <PageHeaderSkeleton />;
};
