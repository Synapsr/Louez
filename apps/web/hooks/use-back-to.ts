"use client";

import { useCallback, useEffect } from "react";

import { usePathname, useRouter } from "next/navigation";

// The page shown just before the current one, in this tab. Kept at module
// level: one navigation history per tab, read by any back button.
let previousPathname: string | null = null;
let currentPathname: string | null = null;

/**
 * Records the dashboard's navigations, so a back button knows whether the page
 * it leads to is the one the user came from. Mounted once, in the layout.
 */
export function useTrackPreviousPathname() {
  const pathname = usePathname();
  useEffect(() => {
    if (pathname === currentPathname) return;
    previousPathname = currentPathname;
    currentPathname = pathname;
  }, [pathname]);
}

/**
 * The last dashboard page shown in this tab, or null (a link opened directly,
 * a refresh). Pages outside the dashboard layout, such as the online store
 * editor, are not tracked: from there it is the page the user came from.
 */
export function getLastDashboardPathname() {
  return currentPathname;
}

/**
 * A back button's navigation to `href`. When `href` is the page the user just
 * came from, the browser's own back: Next restores that page from its client
 * cache, instantly, at its scroll position. Otherwise (a link opened directly,
 * a refresh), a push, which renders it again.
 */
export function useBackTo(href: string) {
  const router = useRouter();
  return useCallback(() => {
    if (previousPathname === href) {
      router.back();
      return;
    }
    router.push(href);
  }, [href, router]);
}
