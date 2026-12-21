"use client";

import Link from "next/link";

import { useTranslations } from "next-intl";

import { Badge } from "@louez/ui";
import { cn } from "@louez/utils";

import {
  type NavigationItem,
  TAB_BAR_KEYS,
} from "@/components/dashboard/dashboard-navigation.constants";
import { NavSubItemBadge } from "@/components/dashboard/nav-sub-item-badge";
import { GroupedListRow } from "@/components/dashboard/shared/grouped-list-row";
import { getMenuSubItems } from "@/components/dashboard/util.navigation-menu";

/**
 * A sidebar entry as Menu rows: its own row (line icon, label, count), then
 * its pages, each a row of its own hung on the label's column, so every page
 * of the sidebar is one tap away without unfolding anything.
 */
export const MenuNavigationItemRows = ({ item }: { item: NavigationItem }) => {
  const t = useTranslations("dashboard.navigation");
  const tSidebar = useTranslations("dashboard.sidebar");
  // Below md the tab bar holds these places already, as in the sidebar's sheet.
  const inTabBar = TAB_BAR_KEYS.has(item.key);

  return (
    <>
      <GroupedListRow
        render={<Link href={item.href} />}
        /* The orb sizes itself with `!`: restated so it sits on the 20px
           column of the line icons. */
        leading={<item.icon className="text-muted-foreground size-5! shrink-0" />}
        trailing={
          item.badgeCount !== undefined &&
          item.badgeCount > 0 && (
            <Badge size="count" variant="notification">
              {item.badgeCount}
              <span className="sr-only">
                {tSidebar("pendingRequests", { count: item.badgeCount })}
              </span>
            </Badge>
          )
        }
        chevron
        itemClassName={cn(inTabBar && "max-md:hidden")}
      >
        <span className="truncate">{t(item.key)}</span>
      </GroupedListRow>
      {getMenuSubItems(item).map((subItem) => (
        <GroupedListRow
          key={subItem.href}
          render={<Link href={subItem.href} />}
          trailing={<NavSubItemBadge alert={subItem.alert} badgeCount={subItem.badgeCount} />}
          chevron
          /* A step quieter than the entry, its label on the entry's label
             column (the row's inset, the 20px icon and the gap). */
          className="text-muted-foreground min-h-11 py-m pl-[calc(var(--space-xl)+1.25rem+var(--space-l))]"
          itemClassName={cn(inTabBar && "max-md:hidden")}
        >
          <span className="truncate">{t(subItem.key)}</span>
        </GroupedListRow>
      ))}
    </>
  );
};
