import { NATIVE_FULL_SCREEN_PATHS, NATIVE_SIGNED_OUT_PATHS } from "@/lib/native/protocol";

/**
 * The pages the Louez app shows in its WebViews: the dashboard, the sign-in
 * pages, the full-screen setup pages, the handoffs and the legal pages. Any
 * other page of the dashboard host (a storefront under `/<slug>`, the partner
 * space, the platform admin) is no part of the app: it gets no bridge, and a
 * link to it opens in the in-app browser.
 */
const NATIVE_APP_PAGE_ROOTS: readonly string[] = [
  "/dashboard",
  ...NATIVE_SIGNED_OUT_PATHS,
  "/register", // a redirect to /signup
  ...NATIVE_FULL_SCREEN_PATHS,
  "/handoffs",
  "/terms",
  "/privacy",
  "/account/delete",
  "/account-deleted",
];

/** Same-origin addresses that are no page: the APIs and the stored images. */
const NATIVE_RESOURCE_ROOTS: readonly string[] = ["/api", "/files"];

const isUnderAny = (pathname: string, roots: readonly string[]) =>
  roots.some((root) => pathname === root || pathname.startsWith(`${root}/`));

/** Whether a path of the dashboard host is a page of the app (`/` only redirects into it). */
export function isNativeAppPagePath(pathname: string): boolean {
  return pathname === "/" || isUnderAny(pathname, NATIVE_APP_PAGE_ROOTS);
}

/** Whether a path of the dashboard host is an API or a stored file rather than a page. */
export function isNativeResourcePath(pathname: string): boolean {
  return isUnderAny(pathname, NATIVE_RESOURCE_ROOTS);
}
