/**
 * What the shell signals read from the page (lib/native/protocol.ts): its
 * theme, its background, its open overlays, its scroll. DOM helpers only, used
 * by the NativePageBridge hooks.
 */

/** False for an element under a hidden ancestor, such as a page kept in an `<Activity>`. */
const isShown = (element: HTMLElement) => element.getClientRects().length > 0;

/** Base UI popups the app treats as overlays (Android back closes them, no pull-to-refresh). */
export const NATIVE_OVERLAY_SELECTOR = [
  "dialog-popup",
  "sheet-popup",
  "drawer-popup",
  "command-dialog-popup",
  "popover-popup",
  "menu-popup",
  "select-popup",
  "combobox-popup",
  "autocomplete-popup",
]
  .map((slot) => `[data-slot="${slot}"][data-open]`)
  .concat('[role="dialog"][data-open]', '[role="alertdialog"][data-open]')
  .join(",");

/**
 * True while any dialog, sheet, drawer, menu or popover of the page is open
 * and shown. A page left for another one stays in the DOM, hidden in an
 * `<Activity>`, with its popups as they were: one left open there is no
 * overlay on screen.
 */
export function hasOpenOverlay(root: ParentNode = document): boolean {
  return Array.from(root.querySelectorAll<HTMLElement>(NATIVE_OVERLAY_SELECTOR)).some(isShown);
}

/**
 * On `<html>` while the page puts the app's tab bar aside (`chrome` signal):
 * the bottom inset is then the home indicator alone, and the bars that stick
 * to the page's bottom run to the screen's edge (styles/native-app.css).
 */
export const NATIVE_TAB_BAR_HIDDEN_ATTRIBUTE = "data-native-tab-bar-hidden";

export function markNativeTabBarHidden(hidden: boolean): void {
  document.documentElement.toggleAttribute(NATIVE_TAB_BAR_HIDDEN_ATTRIBUTE, hidden);
}

/**
 * Marks an area a view scrolls in place of the page (the reservations'
 * planning and calendar): the page's top is that area's top too.
 */
export const NATIVE_SCROLL_ROOT_ATTRIBUTE = "data-native-scroll-root";

/**
 * The scroll areas of the dashboard: the document on a phone, the content box
 * from `md` up, and the areas a shown view scrolls in place of the page.
 */
export function pageScrollers(root: ParentNode = document): HTMLElement[] {
  const contentBoxes = Array.from(root.querySelectorAll<HTMLElement>("[data-dashboard-content]"));
  const viewScrollers = Array.from(
    root.querySelectorAll<HTMLElement>(`[${NATIVE_SCROLL_ROOT_ATTRIBUTE}]`),
  ).filter(isShown);
  return [...contentBoxes, ...viewScrollers];
}

/** Whether the page shows its top (the document, the content box, a view's own scroller). */
export function isScrolledToTop(): boolean {
  if (window.scrollY > 1) return false;
  return pageScrollers().every((scroller) => scroller.scrollTop <= 1);
}

/** Back to the top, smoothly unless the person asked for less motion. */
export function scrollPageToTop(): void {
  const behavior: ScrollBehavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ? "auto"
    : "smooth";
  window.scrollTo({ top: 0, behavior });
  for (const scroller of pageScrollers()) scroller.scrollTo({ top: 0, behavior });
}

/** next-themes writes the resolved theme as a class on `<html>`. */
export function resolvedTheme(): "light" | "dark" {
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

const isTransparent = (color: string) =>
  color === "transparent" || /rgba\([^)]*,\s*0\)$/.test(color) || color.endsWith("/ 0)");

/**
 * The colour at the top of the screen (the header, or the page's ground), for
 * the app's status bar area: the first opaque background from the element
 * there up to `<html>`.
 */
export function pageBackground(): string {
  const fallback = resolvedTheme() === "dark" ? "#0a0a0a" : "#ffffff";
  let element: Element | null = document.elementFromPoint(window.innerWidth / 2, 1);
  while (element) {
    const color = window.getComputedStyle(element).backgroundColor;
    if (color && !isTransparent(color)) return color;
    element = element.parentElement;
  }
  return fallback;
}

/** Closes the top overlay as Escape would: Base UI dismisses the innermost one. */
export function closeTopOverlay(): void {
  const target =
    document.activeElement instanceof HTMLElement ? document.activeElement : document.body;
  target.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Escape",
      code: "Escape",
      bubbles: true,
      cancelable: true,
    }),
  );
}
