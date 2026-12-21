import type { NativePlatform } from "@/lib/native/protocol";

/**
 * How a page of the app comes on screen after a client-side navigation.
 * Pure, so it is tested without a page. Each is a CSS animation of the page
 * itself once the router committed it, live: a tap during the motion lands
 * on what it shows.
 *
 * - `push` / `pop`: a tapped link, the page entering from the trailing edge
 *   (deeper) or from the leading edge (up to a parent).
 * - `return`: a step back or forward in the history. The router commits it
 *   at once, in the `popstate` event, which is never held: once the page is
 *   there, it enters from the leading edge with a fade.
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
/** On the part of the page that moves, while it does (pageMotionSurface). */
export const PAGE_MOTION_SURFACE_ATTRIBUTE = "data-native-page-surface";
/** On the still boxes around it, which cut off what passes their edge. */
export const PAGE_MOTION_FRAME_ATTRIBUTE = "data-native-page-frame";
/**
 * On `<html>` where the WebView animates a registered custom property (CSS
 * `@property`): the page's sticky bars then hold still while it moves.
 */
export const PAGE_MOTION_STEADY_ATTRIBUTE = "data-native-page-steady";

/** How long a tapped link may take to commit its page (the page may fetch first). */
export const TAP_INTENT_MS = 4000;
/** How long a history step may take to commit. */
export const HISTORY_INTENT_MS = 1000;
/**
 * A history step this soon after the page called `history.back()` (or `go`,
 * `forward`) is the page's own: its `popstate` follows within a few frames,
 * and an iOS edge swipe takes longer than this to end.
 */
export const EXPLICIT_HISTORY_MS = 400;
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
    // A relative link goes where the browser takes it: from the page's own URL.
    url = new URL(link.getAttribute("href") ?? "", link.baseURI);
  } catch {
    return null;
  }
  if (url.origin !== origin) return null;
  // The router's path has no trailing slash (`usePathname()`).
  const to = url.pathname.replace(/(.)\/+$/, "$1");
  return { kind: "tap", to, quiet: link.closest(QUIET_SURFACES) != null };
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

/**
 * The part of the page that moves (`surfaces`), and the still boxes around
 * it that cut off what passes their edge (`frames`), picked among what shows
 * when the router commits. With Cache Components the pages left behind stay
 * mounted, hidden (`display: none`) in React's Activity boundaries: the
 * dashboard hidden behind a page without its header (/privacy) must not take
 * that page's motion.
 * - The dashboard's content under its header, its sheet around it (which
 *   clips already).
 * - Else the page's own blocks in the body: what floats over them (portals,
 *   toasts, fixed or absolute layers) stays. The body clips them, and the
 *   root too: without it, the body's clip would go to the viewport, which
 *   still scrolls to a field focused past the edge.
 *
 * Reads nothing outside itself, so the browser test runs it as it is.
 */
export function pageMotionSurface(doc: Document): { frames: Element[]; surfaces: Element[] } {
  const view = doc.defaultView;
  const display = (element: Element) => view?.getComputedStyle(element).display;
  const shown = (element: Element) => {
    for (let node: Element | null = element; node; node = node.parentElement) {
      if (display(node) === "none") return false;
    }
    return true;
  };
  const content = Array.from(doc.querySelectorAll("[data-dashboard-content]")).find(shown);
  if (content?.parentElement) return { frames: [content.parentElement], surfaces: [content] };

  const notPage = new Set([
    "script",
    "style",
    "link",
    "template",
    "noscript",
    "next-route-announcer",
  ]);
  const surfaces = Array.from(doc.body.children).filter((child) => {
    if (notPage.has(child.localName) || child.hasAttribute("data-base-ui-portal")) return false;
    if (child.hasAttribute("hidden")) return false;
    const style = view?.getComputedStyle(child);
    if (!style || style.display === "none" || style.display === "contents") return false;
    // What floats over the page stays; a sticky block would lose its stickiness.
    return !["fixed", "absolute", "sticky"].includes(style.position);
  });
  return { frames: [doc.documentElement, doc.body], surfaces };
}

/**
 * `<html data-native-header-hidden>` (app/styles/native-app.css): the page
 * that shows has no dashboard header, though the document holds one, hidden
 * in a page the router keeps behind it (an Activity boundary: /privacy
 * reached from the dashboard). Without the mark, the style reads the header
 * from the document alone, as on the server's first paint.
 */
export const PAGE_HEADER_HIDDEN_ATTRIBUTE = "data-native-header-hidden";

/** The dashboard's header (dashboard-content-frame.tsx). */
export const DASHBOARD_HEADER = "[data-dashboard-header]";

/**
 * Whether the document holds the dashboard's header, but only where nothing
 * shows (`display: none` or `hidden` on it or around it, as in a boundary
 * React streamed but has not revealed yet): the page that shows has none.
 *
 * Reads nothing outside itself and the header's selector, so the browser
 * test runs it as it is.
 */
export function hidesDashboardHeader(doc: Document): boolean {
  const view = doc.defaultView;
  const shown = (element: Element) => {
    for (let node: Element | null = element; node; node = node.parentElement) {
      if (node.hasAttribute("hidden")) return false;
      if (view?.getComputedStyle(node).display === "none") return false;
    }
    return true;
  };
  const headers = Array.from(doc.querySelectorAll(DASHBOARD_HEADER));
  return headers.length > 0 && !headers.some(shown);
}

/**
 * Calls `changed` whenever the dashboard's header may have come into view
 * or left it: the header added or removed, or a box around it (or itself)
 * shown or hidden by its `style`, `hidden` or `class` (React's Activity
 * hides a page with `display: none`; a streamed boundary waits in a
 * `<div hidden>` until React moves it in). Not once only, when the router
 * commits: right after sign-in, the header streams in after the bridge
 * read the page. Any other change is let by. Returns the stop.
 *
 * Reads nothing outside itself and the header's selector, so the browser
 * test runs it as it is.
 */
export function followDashboardHeader(doc: Document, changed: () => void): () => void {
  const view = doc.defaultView;
  if (!view) return () => {};
  const holdsHeader = (node: Node) =>
    node instanceof view.Element &&
    (node.matches(DASHBOARD_HEADER) || node.querySelector(DASHBOARD_HEADER) !== null);
  const observer = new view.MutationObserver((records) => {
    const headers = Array.from(doc.querySelectorAll(DASHBOARD_HEADER));
    const touched = records.some(
      (record) =>
        headers.some((header) => record.target.contains(header)) ||
        Array.from(record.removedNodes).some(holdsHeader),
    );
    if (touched) changed();
  });
  observer.observe(doc.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["style", "hidden", "class"],
  });
  return () => observer.disconnect();
}
