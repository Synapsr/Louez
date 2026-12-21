"use client";
import { createContext, useContext, useId, useState, type ComponentProps } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  Badge,
  PreviewCard,
  PreviewCardPopup,
  PreviewCardTrigger,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "@louez/ui";
import { ChevronDownIcon } from "@louez/ui/icons";
import { SidebarLink } from "@/components/dashboard/sidebar-link";
import {
  buildNavigationItems,
  type NavigationItem,
  TAB_BAR_KEYS,
} from "@/components/dashboard/dashboard-navigation.constants";
import { NavSubItemBadge } from "@/components/dashboard/nav-sub-item-badge";
import { useHoverIntent } from "@/hooks/use-hover-intent";
import {
  isNavigationItemActive,
  isSubItemActive,
} from "@/components/dashboard/util.navigation-active";
import type { NavigationAiCredits } from "@/components/dashboard/util.navigation-menu";
import { cn } from "@/lib/utils";

type LocalNavigation = {
  href: string;
  availableHrefs?: string[];
  onNavigate: (href: string) => void;
};
const NavigationContext = createContext<LocalNavigation | undefined>(undefined);

const ANALYTICS_PATH = "/dashboard/analytics/";

/**
 * Ventes and Trafic read the same `?period=`: going from one to the other
 * keeps the period being looked at instead of falling back to 30 days. Read
 * from the address at click time, so the sidebar needs no search params.
 */
const analyticsHrefKeepingPeriod = (href: string): string | null => {
  if (!href.startsWith(ANALYTICS_PATH) || !window.location.pathname.startsWith(ANALYTICS_PATH)) {
    return null;
  }
  const period = new URLSearchParams(window.location.search).get("period");
  return period ? `${href}?${new URLSearchParams({ period }).toString()}` : null;
};

function NavigationLink({ href, onClick, ...props }: ComponentProps<typeof SidebarLink>) {
  const local = useContext(NavigationContext);
  const router = useRouter();
  const { isMobile, setOpenMobile } = useSidebar();
  const unavailable = local?.availableHrefs && !local.availableHrefs.includes(String(href));
  return (
    <SidebarLink
      {...props}
      aria-disabled={unavailable || undefined}
      tabIndex={unavailable ? -1 : undefined}
      href={local?.href ?? href}
      prefetch={local ? false : undefined}
      data-navigation-href={String(href)}
      onClick={(event) => {
        onClick?.(event);
        if (local && !event.defaultPrevented) {
          event.preventDefault();
          if (!unavailable) local.onNavigate(String(href));
          return;
        }
        if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey) return;
        const keepingPeriod = typeof href === "string" ? analyticsHrefKeepingPeriod(href) : null;
        if (keepingPeriod) {
          event.preventDefault();
          // SidebarLink closes the drawer only for links it lets through.
          if (isMobile) setOpenMobile(false);
          router.push(keepingPeriod);
        }
      }}
    />
  );
}

/**
 * A row of the rail's flyout: the app's menu row (`POPUP_ITEM`, 8px), stone
 * on hover or focus since these are links, not menu items. The current page
 * takes the menu's chosen ink (Outremer), not a second filled row.
 */
const FLYOUT_ROW =
  "ease-lagon hover:bg-accent hover:text-foreground focus-visible:bg-accent focus-visible:text-foreground data-active:text-primary flex min-h-8 items-center gap-l corner-m px-l py-s text-body-m font-medium outline-none transition-colors duration-100";

/**
 * A marker dot at the rail square's top-right, just past the icon's edge: on
 * the icon it bit the calendar and melted into the assistant's pink orb.
 */
const RAIL_DOT = "absolute top-1 left-[calc(50%+10px)] hidden group-data-[collapsible=icon]:block";

const DashboardNavItem = ({ item, pathname }: { item: NavigationItem; pathname: string }) => {
  const t = useTranslations("dashboard.navigation");
  const tSidebar = useTranslations("dashboard.sidebar");
  // A sub-entry can sit outside the parent's path (the AI wallet lives at
  // `/dashboard/ai-credits`), so the section counts as yours whenever any of
  // its rows is — otherwise the tree would close over the current page.
  const activeSub = item.items?.some((sub) => isNavigationItemActive(pathname, sub.href)) ?? false;
  const active = activeSub || isNavigationItemActive(pathname, item.activeHref ?? item.href);
  // Inside a section, the current page is one of the sub-entries — so the
  // parent drops the active card and keeps only the ink of an opened section.
  // Two stacked "selected" rows otherwise fight over which one you are on.
  // A section with no matching sub-entry keeps its card — otherwise nothing in
  // the sidebar would answer "where am I".
  const openSection = activeSub;
  const { state, isMobile } = useSidebar();
  // The mobile sheet is never "collapsed" — it just isn't a rail.
  const collapsedToRail = state === "collapsed" && !isMobile;
  const hasSubItems = Boolean(item.items?.length);
  // A section shows its pages while you are inside it. Outside, they unfold
  // on a deliberate hover (see `useHoverIntent`) or with the chevron, which
  // pins the choice — the row itself still opens the section's first page.
  // A pinned choice is dropped when the section becomes (or stops being)
  // yours, so the tree follows the page.
  const [unfolded, setUnfolded] = useState<{ value: boolean; whenActive: boolean } | null>(null);
  const pinned = unfolded !== null && unfolded.whenActive === active ? unfolded.value : null;
  const hoverIntent = useHoverIntent(hasSubItems && !collapsedToRail && !active && pinned === null);
  const expanded = pinned ?? (active || hoverIntent.hovered);
  const subListId = useId();

  const opensFlyout = hasSubItems && collapsedToRail;
  const button = (
    <SidebarMenuButton
      render={<NavigationLink href={item.href} />}
      /* Unfolded, the current sub-entry carries the state. In the rail the
         sub-entries are hidden, so the section's icon carries it instead —
         otherwise no icon would say where you are. */
      isActive={active && (!openSection || collapsedToRail)}
      /* The rail shows icons alone: a tab names itself in a tooltip, a section
         in its flyout (which lists its pages), so the two never stack. */
      tooltip={opensFlyout ? undefined : t(item.key)}
      className={cn(openSection && "text-foreground")}
    >
      <item.icon />
      <span>{t(item.key)}</span>
    </SidebarMenuButton>
  );

  return (
    <SidebarMenuItem
      onPointerEnter={hoverIntent.onPointerEnter}
      onPointerLeave={hoverIntent.onPointerLeave}
      className={cn(TAB_BAR_KEYS.has(item.key) && "in-data-[mobile=true]:hidden")}
    >
      {item.items?.length && collapsedToRail ? (
        /* The rail hides the sub-entries, which would leave every page but the
           first one of a section unreachable. The flyout is the rail's version
           of the expanded tree: it names the section and lists it. */
        <PreviewCard>
          {/* A preview card waits ~600ms by default — right for a link
              preview, far too slow for a navigation rail. */}
          <PreviewCardTrigger delay={80} closeDelay={120} render={button} />
          <PreviewCardPopup side="right" align="start" sideOffset={10} className="w-52 p-xs">
            <div className="flex w-full min-w-0 flex-col gap-xxs">
              {/* The section's own page, when no row lists it (the assistant's
                  chat), heads the list as one more row: the section's pages
                  read as one list. A bold title over a separator looked like a
                  heading, not like the link it is. A section whose page is
                  already one of its rows (analytics) shows its rows alone. */}
              {item.items.some((subItem) => subItem.href === item.href) ? null : (
                <NavigationLink
                  href={item.href}
                  data-active={pathname === item.href || undefined}
                  aria-current={pathname === item.href ? "page" : undefined}
                  className={cn(FLYOUT_ROW, "text-foreground/75 data-active:font-semibold")}
                >
                  {t(item.key)}
                </NavigationLink>
              )}
              {item.items.map((subItem) => (
                <NavigationLink
                  key={subItem.href}
                  href={subItem.href}
                  data-active={isSubItemActive(pathname, subItem, item.items ?? []) || undefined}
                  aria-current={
                    isSubItemActive(pathname, subItem, item.items ?? []) ? "page" : undefined
                  }
                  className={cn(FLYOUT_ROW, "text-foreground/75 data-active:font-semibold")}
                >
                  {t(subItem.key)}
                  <NavSubItemBadge alert={subItem.alert} badgeCount={subItem.badgeCount} />
                </NavigationLink>
              ))}
            </div>
          </PreviewCardPopup>
        </PreviewCard>
      ) : (
        button
      )}
      {hasSubItems && (
        /* Says "this tab holds several pages" now that they no longer unfold
           on hover, and unfolds them on a click. It sits over the row's right
           edge like a menu action; the rail has the flyout instead. Its 16px
           glyph in a 24px button: --space-xs puts the glyph on the row's inset
           (--space-m), the column the count badge ends on. */
        <button
          type="button"
          /* Marks the row as carrying an action, which reserves its right edge
             so a long label truncates before the chevron. */
          data-sidebar="menu-action"
          aria-expanded={expanded}
          aria-controls={subListId}
          aria-label={tSidebar("sectionPages", { section: t(item.key) })}
          onClick={() => setUnfolded({ value: !expanded, whenActive: active })}
          className="text-muted-foreground hover:text-foreground hover:bg-accent focus-visible:ring-ring ease-lagon absolute top-1.5 right-(--space-xs) flex size-6 items-center justify-center corner-full transition-colors duration-150 outline-hidden group-data-[collapsible=icon]:hidden focus-visible:ring-2"
        >
          <ChevronDownIcon
            aria-hidden
            className={cn(
              "ease-lagon size-4 transition-transform duration-200 motion-reduce:transition-none",
              expanded && "rotate-180",
            )}
          />
        </button>
      )}
      {item.badgeCount !== undefined && item.badgeCount > 0 && (
        <>
          {/* The base badge re-inks itself on the row's hover and active states,
              which turned the count dark on its blue: both are restated. */}
          {/* The menu badge only places it; the count is the notification
              Badge, whose own ink holds on the row's hover and active states. */}
          <SidebarMenuBadge className="px-zero peer-data-[size=default]/menu-button:top-2">
            <Badge size="count" variant="notification">
              {item.badgeCount}
              <span className="sr-only">
                {tSidebar("pendingRequests", { count: item.badgeCount })}
              </span>
            </Badge>
          </SidebarMenuBadge>
          {/* Collapsed to the rail, the count becomes a dot on the icon. */}
          <Badge aria-hidden dot size="count" variant="notification" className={RAIL_DOT} />
        </>
      )}
      {item.alert && (
        /* The vertical offset has to be restated under the same
           `peer-data-[size]` variant as the default it replaces, otherwise the
           more specific default wins and the dot rides high on these `h-9`
           buttons. A section also carries its chevron at the right edge, so
           its dot steps left of it. */
        <SidebarMenuBadge
          className={cn(
            "peer-data-[size=default]/menu-button:top-3.5 size-2 min-w-0 p-zero",
            hasSubItems && "right-9",
          )}
        >
          <Badge dot size="count" variant="notification">
            {tSidebar("aiCreditsLow")}
          </Badge>
        </SidebarMenuBadge>
      )}
      {item.alert && (
        /* Collapsed sidebar: the badge is hidden by its own styles, so the
           icon carries a bare dot instead. */
        <Badge aria-hidden dot size="count" variant="notification" className={RAIL_DOT} />
      )}
      {item.items && (
        /* Sub-entries are noise until the section is yours: they show once you
           are inside it, or once its chevron unfolds them. They no longer open
           on hover: the reveal pushed the rows below down under the pointer,
           which then had to chase the entry it was aiming at. `0fr`/`1fr` on a
           grid row is what makes an auto height animatable — the inner wrapper
           clips the overflow while it closes. The phone's "Menu" sheet folds
           them the same way: unfolded, its sections ran past the screen and
           buried Paramètres, Nouveautés and Aide under a scroll. */
        <div
          id={subListId}
          className={cn(
            "grid transition-[grid-template-rows] duration-200 ease-lagon group-data-[collapsible=icon]:hidden motion-reduce:transition-none",
            expanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
          )}
        >
          {/* Folded, the entries stay out of the tab order: `inert` keeps
              keyboard focus from landing on links nobody can see. */}
          <div className="overflow-hidden" inert={!expanded || undefined}>
            {/* The guide line is pulled under the centre of the parent icon (12px
                of pill padding + half an 18px icon) so the sub-entries hang off
                it, and their labels land on the parent label's column. */}
            <SidebarMenuSub className="mx-zero mt-xxs ml-xxl gap-xxs py-xs pr-zero pl-m">
              {item.items.map((subItem) => {
                const subActive = isSubItemActive(pathname, subItem, item.items ?? []);

                return (
                  <SidebarMenuSubItem
                    key={subItem.href}
                    /* Lights the stretch of guide line next to the current page
                       — the tree equivalent of the card, drawn on the line. */
                    className={cn(
                      "before:bg-primary before:absolute before:top-1 before:bottom-1 before:-left-2.25 before:w-0.5 before:corner-full before:opacity-0 before:transition-opacity before:duration-200 before:content-['']",
                      subActive && "before:opacity-100",
                    )}
                  >
                    <SidebarMenuSubButton
                      render={<NavigationLink href={subItem.href} />}
                      isActive={subActive}
                      /* A smaller copy of the top-level current row: the
                         Outremer wash, the label in ink. At rest the
                         sub-entries stay a step quieter than their parent. */
                      className={cn(
                        "h-8",
                        "text-muted-foreground transition-[background-color,color,box-shadow] duration-150",
                        "hover:text-foreground hover:bg-accent",
                        "data-active:bg-sidebar-current data-active:text-foreground data-active:hover:bg-sidebar-current",
                        "not-in-[.theme-lagon]:data-active:shadow-hairline",
                        "data-[size=md]:text-body-m",
                        "data-active:font-medium",
                      )}
                    >
                      <span>{t(subItem.key)}</span>
                      <NavSubItemBadge alert={subItem.alert} badgeCount={subItem.badgeCount} />
                    </SidebarMenuSubButton>
                  </SidebarMenuSubItem>
                );
              })}
            </SidebarMenuSub>
          </div>
        </div>
      )}
    </SidebarMenuItem>
  );
};

export const DashboardNavigation = ({
  pathname,
  aiCredits = null,
  pendingRequestCount = 0,
  localNavigation,
}: {
  pathname: string;
  aiCredits?: NavigationAiCredits | null;
  /** Requests waiting on the owner, shown on Réservations. */
  pendingRequestCount?: number;
  localNavigation?: LocalNavigation;
}) => {
  return (
    <NavigationContext value={localNavigation}>
      <SidebarContent className="max-md:px-m ">
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {buildNavigationItems(aiCredits, pendingRequestCount).map((item) => (
                <DashboardNavItem key={item.href} item={item} pathname={pathname} />
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
    </NavigationContext>
  );
};
