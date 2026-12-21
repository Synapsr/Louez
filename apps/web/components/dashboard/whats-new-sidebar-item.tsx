"use client";

import { useTranslations } from "next-intl";

import { SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem } from "@louez/ui";
import { WhatsNewLineIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

import { useDashboardPathname } from "@/components/dashboard/dashboard-local-navigation";
import { SidebarLink } from "@/components/dashboard/sidebar-link";
import { usePeriodicFlip } from "@/components/dashboard/use-periodic-flip";
import { useWhatsNew } from "@/hooks/use-whats-new";
import { WHATS_NEW_PAGE_PATH } from "@/lib/whats-new.constants";

/**
 * Changelog entry point, sitting with the other utilities at the foot of the
 * sidebar. The counter is the only place the unread total is surfaced, so it
 * also has to survive the collapsed sidebar — where the badge is hidden and a
 * dot on the icon takes over.
 */
export const WhatsNewSidebarItem = () => {
  const t = useTranslations("dashboard.whatsNew");
  const pathname = useDashboardPathname();
  const { unseenCount } = useWhatsNew();

  const active = pathname === WHATS_NEW_PAGE_PATH || pathname.startsWith(`${WHATS_NEW_PAGE_PATH}/`);
  const { flipping, onFlipEnd } = usePeriodicFlip(unseenCount > 0);

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={active}
        render={<SidebarLink href={WHATS_NEW_PAGE_PATH} />}
        tooltip={t("title")}
      >
        {/* Periodic 3D turn while entries are unread — the badge alone is easy
              to scroll past. */}
        <WhatsNewLineIcon
          className={cn(flipping && "animate-whats-new-flip")}
          onAnimationEnd={onFlipEnd}
        />
        <span>{t("title")}</span>
      </SidebarMenuButton>
      {unseenCount > 0 && (
        <>
          {/* News is not a task: a quiet neutral dot, no count, no ring — the
                raspberry stays for what waits on the owner. `top-3.5` has to be
                restated under the same `peer-data-[size]` variant as the
                default it replaces, otherwise the more specific default wins. */}
          <SidebarMenuBadge className="bg-muted-foreground/50 peer-data-[size=default]/menu-button:top-3.5 right-3 size-2 min-w-0 corner-full p-zero">
            <span className="sr-only">{t("unread")}</span>
          </SidebarMenuBadge>
          {/* Collapsed sidebar: the badge is hidden by its own styles, so the
                icon carries the same dot. */}
          <span
            aria-hidden
            className={cn(
              "absolute top-1 left-[calc(50%+10px)] hidden size-2",
              "corner-full",
              "bg-muted-foreground/50",
              "group-data-[collapsible=icon]:block",
            )}
          />
        </>
      )}
    </SidebarMenuItem>
  );
};
