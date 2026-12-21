// The sidebar entries a demo scene can show, and the dashboard address each one answers to.
export const DASHBOARD_SCENE_PAGES = {
  dashboard: { href: "/dashboard" },
  reservations: { href: "/dashboard/reservations" },
  customers: { href: "/dashboard/customers" },
  products: { href: "/dashboard/products" },
  analytics: { href: "/dashboard/analytics/sales" },
  team: { href: "/dashboard/team" },
  settings: { href: "/dashboard/settings" },
} as const;
export type DashboardScenePage = keyof typeof DASHBOARD_SCENE_PAGES;

// The section each page's links fall under: analytics has no page of its own.
const SECTIONS: [DashboardScenePage, string][] = [
  ["reservations", "/dashboard/reservations"],
  ["customers", "/dashboard/customers"],
  ["products", "/dashboard/products"],
  ["analytics", "/dashboard/analytics"],
  ["team", "/dashboard/team"],
  ["settings", "/dashboard/settings"],
];

/**
 * The scene page a link of the dashboard opens, or null for anything else (an absolute
 * address, the account, a creation form). Creating is not browsing: `/new` is never a page.
 */
export const getDashboardScenePage = (href: string): DashboardScenePage | null => {
  if (!href.startsWith("/")) return null;
  const path = href.split(/[?#]/)[0].replace(/\/$/, "") || "/";
  if (path === "/dashboard") return "dashboard";
  if (path.split("/").includes("new")) return null;
  const section = SECTIONS.find(([, prefix]) => path === prefix || path.startsWith(`${prefix}/`));
  return section?.[0] ?? null;
};

/** What a visitor leaving the scene's pages asked for: the storefront, a booking, or anything else. */
export type DashboardSceneExit = "storefront" | "create" | "page";

export const getDashboardSceneExit = (href: string, storefrontUrl: string): DashboardSceneExit => {
  if (storefrontUrl && href.startsWith(storefrontUrl)) return "storefront";
  if (href.startsWith("/dashboard/reservations/new")) return "create";
  return "page";
};

const RESERVATIONS_VIEWS = ["list", "calendar", "planning"] as const;
export type ReservationsSceneView = (typeof RESERVATIONS_VIEWS)[number];

/**
 * What a link of the reservations section opens: a reservation's file
 * (`/dashboard/reservations/<id>`), or the list in the view its `?view=` names, the list otherwise.
 */
export const getReservationsSceneTarget = (
  href: string,
): { reservationId: string } | { view: ReservationsSceneView } => {
  const [path, query = ""] = href.split("?");
  const reservationId = path.split("/")[3];
  if (reservationId) return { reservationId };
  const requested = new URLSearchParams(query).get("view");
  return { view: RESERVATIONS_VIEWS.find((view) => view === requested) ?? "list" };
};
