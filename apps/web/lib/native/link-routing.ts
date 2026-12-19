import { isNativeAppPagePath, isNativeResourcePath } from "@/lib/native/app-pages";
import { NATIVE_PURCHASE_HOSTS, isNativeDownloadPath } from "@/lib/native/protocol";

/**
 * Where a link of the page should go inside the app: a file to hand over, a
 * page outside the app for the in-app browser (another site, or a storefront
 * of the dashboard host), or the WebView's own navigation (the app's pages,
 * `mailto:`, `tel:`, `sms:`, wa.me — the app routes those itself).
 */
export type NativeLinkRoute =
  | { kind: "download"; url: string; filename: string | null }
  | { kind: "external"; url: string }
  | { kind: "page" };

const SYSTEM_HOSTS = new Set(["wa.me", "api.whatsapp.com"]);

export function routeNativeLink({
  href,
  origin,
  download,
}: {
  href: string;
  /** The page's origin. */
  origin: string;
  /** The anchor's `download` attribute: null when absent, "" when present without a name. */
  download: string | null;
}): NativeLinkRoute {
  let url: URL;
  try {
    url = new URL(href, origin);
  } catch {
    return { kind: "page" };
  }

  if (url.protocol === "blob:" || url.protocol === "data:") {
    return download !== null
      ? { kind: "download", url: url.href, filename: download || null }
      : { kind: "page" };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return { kind: "page" };

  if (url.origin === origin) {
    if (download !== null || isNativeDownloadPath(url.pathname)) {
      return { kind: "download", url: url.href, filename: download || null };
    }
    if (isNativeAppPagePath(url.pathname) || isNativeResourcePath(url.pathname)) {
      return { kind: "page" };
    }
    // A storefront or another page of this host that is no part of the app.
    return { kind: "external", url: url.href };
  }

  // The app routes these itself: system apps, and purchase pages it refuses with its own notice.
  if (SYSTEM_HOSTS.has(url.hostname) || NATIVE_PURCHASE_HOSTS.includes(url.hostname)) {
    return { kind: "page" };
  }
  // Leaving the dashboard, in a new tab or not: the in-app browser, beside the dashboard.
  return { kind: "external", url: url.href };
}
