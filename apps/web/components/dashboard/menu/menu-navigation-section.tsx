"use client";

import { useTranslations } from "next-intl";

import type { NavigationItem } from "@/components/dashboard/dashboard-navigation.constants";
import { GroupedListSection } from "@/components/dashboard/shared/grouped-list-section";
import type { NavigationMenuGroup } from "@/components/dashboard/util.navigation-menu";

import { MenuNavigationItemRows } from "./menu-navigation-item-rows";

/** One group of the sidebar's places on the Menu page. */
export const MenuNavigationSection = ({
  group,
  items,
}: {
  group: NavigationMenuGroup;
  items: NavigationItem[];
}) => {
  const t = useTranslations("dashboard.menu.groups");
  const tSidebar = useTranslations("dashboard.sidebar");
  const tNavigation = useTranslations("dashboard.navigation");

  // The assistant's group is its one entry: a heading would only repeat the row.
  const title = {
    activity: t("activity"),
    assistant: undefined,
    store: t("store"),
    management: tSidebar("manage"),
  }[group];

  return (
    <GroupedListSection title={title} label={title ? undefined : tNavigation("aiAssistant")}>
      {items.map((item) => (
        <MenuNavigationItemRows key={item.href} item={item} />
      ))}
    </GroupedListSection>
  );
};
