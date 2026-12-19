import type { ComponentType } from "react";

import {
  AnalyticsLineIcon,
  CollaboratorsLineIcon,
  CustomersLineIcon,
  HomeLineIcon,
  ProductLineIcon,
  ReservationsLineIcon,
  SettingsLineIcon,
  VisibilityLineIcon,
} from "@louez/ui/icons";

import { RailSizedAiIcon } from "@/components/dashboard/rail-sized-ai-icon";
import { RESERVATIONS_NAV_HREF } from "@/components/dashboard/util.navigation-active";
import type {
  NavigationAiCredits,
  NavigationMenuGroup,
} from "@/components/dashboard/util.navigation-menu";

/**
 * The dashboard's places, in one list: the sidebar draws it as its nav (and
 * the phone's « Menu » sheet), the Menu page (/dashboard/menu) as grouped
 * rows. An entry added here reaches both.
 */

export interface NavigationSubItem {
  key: string;
  href: string;
  /** Discreet warning marker on the sub-row (currently: AI credits running out). */
  alert?: boolean;
  /** Numeric badge on the sub-row (currently: the AI credit balance). */
  badgeCount?: number;
}

export interface NavigationItem {
  key: string;
  href: string;
  icon: ComponentType<{ className?: string }>;
  /** Where the Menu page lists the entry; the sidebar keeps one flat list. */
  menuGroup: NavigationMenuGroup;
  /** Path the active state is derived from, when it is wider than `href`. */
  activeHref?: string;
  /** Sub-entries listed under the item (hidden while the sidebar is collapsed). */
  items?: NavigationSubItem[];
  /** A count the entry carries: requests waiting on the owner, on Réservations. */
  badgeCount?: number;
  /**
   * Draws the discreet warning marker. The AI credit balance now lives on a
   * sub-entry, so the parent only ever relays its alert — the rail hides
   * sub-entries and the expanded tree keeps them closed until you are in the
   * section, and the warning has to reach you either way.
   */
  alert?: boolean;
}

const mainNavigation: NavigationItem[] = [
  { key: "home", href: "/dashboard", icon: HomeLineIcon, menuGroup: "activity" },
  // The bare page reopens the last view used, as prod (RESERVATIONS_NAV_HREF).
  {
    key: "reservations",
    href: RESERVATIONS_NAV_HREF,
    icon: ReservationsLineIcon,
    menuGroup: "activity",
  },
  {
    key: "customers",
    href: "/dashboard/customers",
    icon: CustomersLineIcon,
    menuGroup: "activity",
  },
];

/** What the assistant produces first, then what configures it. */
const aiAssistantSubItems: NavigationSubItem[] = [
  { key: "aiConversations", href: "/dashboard/ai-assistant/conversations" },
  { key: "aiAdvisor", href: "/dashboard/ai-assistant/advisor" },
  { key: "aiVoice", href: "/dashboard/ai-assistant/voice" },
];

const catalogNavigation: NavigationItem[] = [
  { key: "products", href: "/dashboard/products", icon: ProductLineIcon, menuGroup: "store" },
];

/**
 * « Se faire connaître »: always in the sidebar, so the guide and its AI part
 * stay reachable once the home card is closed (docs/product/visibilite-boutiques.md).
 */
const visibilityNavigation: NavigationItem = {
  key: "visibility",
  href: "/dashboard/visibility",
  icon: VisibilityLineIcon,
  menuGroup: "store",
  items: [
    { key: "visibilityFirstCustomers", href: "/dashboard/visibility" },
    { key: "visibilityAi", href: "/dashboard/visibility/ai" },
    { key: "visibilityPartners", href: "/dashboard/visibility/partners" },
  ],
};

const analyticsNavigation: NavigationItem[] = [
  {
    key: "analytics",
    href: "/dashboard/analytics/sales",
    icon: AnalyticsLineIcon,
    menuGroup: "activity",
    // The entry has no landing page of its own, so it lights up for the whole
    // section rather than for its own href.
    activeHref: "/dashboard/analytics",
    items: [
      { key: "analyticsSales", href: "/dashboard/analytics/sales" },
      { key: "analyticsTraffic", href: "/dashboard/analytics/traffic" },
      { key: "analyticsAi", href: "/dashboard/analytics/ai" },
    ],
  },
];

const managementNavigation: NavigationItem[] = [
  // A briefcase, not people: two people icons side by side (Clients, Équipe)
  // read as one once the rail shows icons alone.
  { key: "team", href: "/dashboard/team", icon: CollaboratorsLineIcon, menuGroup: "management" },
  { key: "settings", href: "/dashboard/settings", icon: SettingsLineIcon, menuGroup: "management" },
];

/**
 * The AI wallet only exists when the operator sells credits, so the assistant
 * section is assembled per render rather than declared once: without credits it
 * is three entries, with them the wallet joins as a fourth.
 */
const buildAiAssistantItem = (aiCredits: NavigationAiCredits | null): NavigationItem => {
  const alert = aiCredits !== null && aiCredits.hasUsedCredits && aiCredits.low;

  return {
    key: "aiAssistant",
    href: "/dashboard/ai-assistant",
    // The assistant is the orb, as everywhere else in the dashboard.
    icon: RailSizedAiIcon,
    menuGroup: "assistant",
    // The balance warning has to survive the wallet moving into a sub-entry:
    // the rail hides sub-entries, and the expanded tree only reveals them once
    // you are in the section, so the parent carries the marker.
    alert,
    items: aiCredits
      ? [
          ...aiAssistantSubItems,
          {
            key: "aiCredits",
            href: "/dashboard/ai-credits",
            alert,
            badgeCount:
              aiCredits.credits !== null && (aiCredits.credits > 0 || aiCredits.hasUsedCredits)
                ? aiCredits.credits
                : undefined,
          },
        ]
      : aiAssistantSubItems,
  };
};

/**
 * The nav is one flat, evenly spaced list. It used to be split into titled
 * sections ("Catalogue", "Gestion"), then into untitled runs with air between
 * them — but every row already names its page, so the grouping only added
 * height and an uneven rhythm. The order still follows the old sections.
 * `pendingRequestCount` is the requests waiting on the owner, on Réservations.
 */
export const buildNavigationItems = (
  aiCredits: NavigationAiCredits | null,
  pendingRequestCount = 0,
): NavigationItem[] => [
  ...mainNavigation.map((item) =>
    item.key === "reservations" ? { ...item, badgeCount: pendingRequestCount } : item,
  ),
  buildAiAssistantItem(aiCredits),
  ...catalogNavigation,
  // Purchase invoices (reception) are reachable from Settings → Facturation
  // électronique while e-invoicing adoption is low; add them back to the nav
  // once merchants actually live in that inbox.
  // « Se faire connaître », then its results.
  visibilityNavigation,
  ...analyticsNavigation,
  ...managementNavigation,
];

/** Entries the phone's tab bar already shows, so its "Menu" leaves them out. */
export const TAB_BAR_KEYS: ReadonlySet<string> = new Set(["home", "reservations", "customers"]);
