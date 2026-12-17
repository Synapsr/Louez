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
 * Where « Réservations » leads (nav, tab bar, shortcut, palette): the bare
 * page, which reopens the last view used, list, calendar or planning, as in
 * prod. The Liste / Calendrier / Planning tabs of the page switch it and
 * remember the choice.
 */
export const RESERVATIONS_NAV_HREF = "/dashboard/reservations";
