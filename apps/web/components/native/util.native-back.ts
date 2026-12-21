/**
 * The page's own way back, in the app. Each tab of the app keeps its own
 * history, and a page may be opened in any of them (a customer's reservation
 * in the Customers tab): a back button that loads its parent page would
 * stack a new page on that tab, and lead elsewhere than the page the person
 * came from. In the app it steps back in the history instead, when there is
 * a page before. Pure, so it is tested without a page.
 */

import { NATIVE_BACK_LINK_ATTRIBUTE } from "@/lib/native/protocol";

/** The props that mark a link back to the page above (`NATIVE_BACK_LINK_ATTRIBUTE`). */
export const nativeBackLinkProps = { [NATIVE_BACK_LINK_ATTRIBUTE]: "" } as const;

const BACK_LINKS = `a[href][${NATIVE_BACK_LINK_ATTRIBUTE}]`;

/** The part of `window` read to know whether a step in the history goes somewhere. */
export interface HistoryView {
  history: Pick<History, "length">;
  navigation?: { currentEntry: { index: number } | null; entries(): readonly unknown[] };
}

/**
 * Whether a step of `delta` in the history surely lands on a page of this
 * site. With the Navigation API (Android's WebView, recent iOS), its entries
 * tell. Without it, a step forward is never counted: the newest entry cannot
 * be told from the others. A step back goes somewhere unless the history has
 * a single entry.
 */
export function canTraverseHistory(view: HistoryView, delta: number): boolean {
  const navigation = view.navigation;
  const index = navigation?.currentEntry?.index;
  if (!navigation || index === undefined || index < 0) {
    return delta < 0 && view.history.length > 1;
  }
  const target = index + delta;
  return target >= 0 && target < navigation.entries().length;
}

/**
 * The back link a click on `target` follows (`NATIVE_BACK_LINK_ATTRIBUTE`), or
 * none: a plain click on a link of this site that opens in the page.
 */
export function backLinkOf(
  target: Element | null,
  { origin, modified }: { origin: string; modified: boolean },
): HTMLAnchorElement | null {
  if (modified) return null;
  const link = target?.closest<HTMLAnchorElement>(BACK_LINKS) ?? null;
  if (!link || link.hasAttribute("download")) return null;
  const opens = link.getAttribute("target");
  if (opens && opens !== "_self") return null;
  try {
    return new URL(link.getAttribute("href") ?? "", link.baseURI).origin === origin ? link : null;
  } catch {
    return null;
  }
}
