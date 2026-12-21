import type { NativePlatform } from "@/lib/native/protocol";

/**
 * How a page of the app comes on screen after a client-side navigation.
 * Pure, so it is tested without a page.
 *
 * - `push` / `pop`: a tapped link, run as a view transition of the
 *   document's root snapshot, pushed in from the trailing edge (deeper) or
 *   popped back from the leading edge (up to a parent).
 * - `return`: a step back or forward in the history. The router commits it
 *   at once, in the `popstate` event, which is never held: once the page is
 *   there, it enters from the leading edge with a fade (a CSS animation).
 */
export type PageMotion = "push" | "pop" | "return";

/** What led to the navigation the router is about to commit, and where it goes. */
export type PageMotionIntent =
  /** A tap on an in-app link to `to`. `quiet`: on a tab strip or a segmented control, which swaps content in place. */
  | { kind: "tap"; to: string; quiet: boolean }
  /** Back or forward in the history, to `to`. `explicit`: the page asked for it (an in-page back button), not a gesture. */
  | { kind: "history"; to: string; explicit: boolean };

/** `<html data-native-page-motion="push|pop|return">` while the motion plays (app/styles/native-app.css). */
export const PAGE_MOTION_ATTRIBUTE = "data-native-page-motion";

/** How long a tapped link may take to commit its page (the page may fetch first). */
export const TAP_INTENT_MS = 4000;
/** How long a history step may take to commit. */
export const HISTORY_INTENT_MS = 1000;
/** A history step this soon after the page called `history.back()` (or `go`, `forward`) is the page's own. */
export const EXPLICIT_HISTORY_MS = 1000;
/** Longer than the longest motion: the attribute then goes. */
export const PAGE_MOTION_CLEAR_MS = 700;

/** Controls that swap content in place: no page motion from them. */
const QUIET_SURFACES =
  '[role="tablist"], [data-slot="tabs-list"], [data-slot="segmented-control"], [data-slot="toggle-group"]';

const under = (path: string, root: string): boolean =>
  root === "/" ? path.startsWith("/") : path.startsWith(`${root}/`);

/**
 * The intent of a click on `target`, or none: only a plain click on a link
 * to a page of this site navigates in place (a link that opens a tab or
 * downloads a file, a modified click, any other control does not).
 */
export function tapIntent(
  target: Element | null,
  { origin, modified }: { origin: string; modified: boolean },
): PageMotionIntent | null {
  if (modified) return null;
  const link = target?.closest<HTMLAnchorElement>("a[href]") ?? null;
  if (!link || link.hasAttribute("download")) return null;
  const opens = link.getAttribute("target");
  if (opens && opens !== "_self") return null;
  let url: URL;
  try {
    url = new URL(link.getAttribute("href") ?? "", `${origin}/`);
  } catch {
    return null;
  }
  if (url.origin !== origin) return null;
  return { kind: "tap", to: url.pathname, quiet: link.closest(QUIET_SURFACES) != null };
}

/**
 * The motion of a navigation from `from` to `to`, or none: the same page (a
 * filter in the query), nothing the user did (a redirect, a link that led
 * elsewhere), a tab strip, or a history step on iOS the page did not ask
 * for: the WebView's edge swipe already slid the page back, a second slide
 * would play it twice.
 */
export function pageMotion({
  from,
  to,
  intent,
  platform,
}: {
  from: string | null;
  to: string;
  intent: PageMotionIntent | null;
  platform: NativePlatform;
}): PageMotion | null {
  if (from === null || from === to || intent === null || intent.to !== to) return null;
  if (intent.kind === "history") {
    return platform === "ios" && !intent.explicit ? null : "return";
  }
  if (intent.quiet) return null;
  // A link up to a parent page goes back, any other one goes deeper.
  return under(from, to) ? "pop" : "push";
}
