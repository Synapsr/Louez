/** Whether a sidebar entry is the current page, or holds it. */
export const isNavigationItemActive = (pathname: string, href: string) => {
  if (href === "/dashboard") {
    return pathname === "/dashboard";
  }

  return pathname === href || pathname.startsWith(`${href}/`);
};

/**
 * A sub-entry is the current page when the path is its own, unless a sibling
 * deeper under it matches too: on /dashboard/visibility/ai, the entry for
 * /dashboard/visibility stays off.
 */
export const isSubItemActive = (
  pathname: string,
  subItem: { href: string },
  siblings: readonly { href: string }[],
) =>
  isNavigationItemActive(pathname, subItem.href) &&
  !siblings.some(
    (sibling) =>
      sibling.href.length > subItem.href.length &&
      sibling.href.startsWith(`${subItem.href}/`) &&
      isNavigationItemActive(pathname, sibling.href),
  );

/**
 * Where the nav's « Réservations » leads: always the list, the one view with a
 * search. A bare /dashboard/reservations reopens the last view used (often the
 * calendar, which has none); the Liste / Calendrier / Planning tabs of the page
 * still switch and remember the view as before. The entry's own path stays
 * /dashboard/reservations, so its active state is unchanged.
 */
export const RESERVATIONS_NAV_HREF = "/dashboard/reservations?view=list";
