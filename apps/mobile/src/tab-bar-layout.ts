/**
 * Geometry and visibility of the floating tab bar: the dashboard's phone tab
 * bar (apps/web/components/dashboard/mobile-tab-bar.tsx) drawn natively. Pure
 * (no React Native import) so it runs under `node --test`;
 * `components/tab-bar.tsx` draws it and the WebViews read the room it takes
 * (`--louez-native-bottom-inset`).
 */
import type { NativeTabId } from "./bridge/protocol";

/** Height of the island (`h-16`). */
export const ISLAND_HEIGHT = 64;
/** Gap between the island and the screen's sides (`--space-l`). */
export const ISLAND_SIDE_MARGIN = 12;
/** Widest island (landscape, large phones); centred beyond that. */
export const ISLAND_MAX_WIDTH = 560;
/** Gap under the island when the screen has no bottom safe area. */
export const ISLAND_MIN_BOTTOM_GAP = 10;
/** iOS: the island sits this far into the home indicator's area. */
export const ISLAND_SAFE_AREA_OVERLAP = 8;
/** Android: air between the island and the system navigation, never overlapped. */
export const ANDROID_NAVIGATION_GAP = 8;
/** Padding of the island's row of slots (`px-s py-s`). */
export const ISLAND_PADDING = 6;
/** Inset of the stone pill inside its slot (`px-xxs`). */
export const PILL_HORIZONTAL_INSET = 2;
/** Diameter of the + disc (54px) and how far it rises above the island (`-top-5`). */
export const CREATE_BUTTON_SIZE = 54;
export const CREATE_BUTTON_RISE = 20;
/** The cut-out around the + (68px, filled with the page's ground). */
export const CREATE_NOTCH_SIZE = 68;

export type ShellPlatform = "ios" | "android";

/** Items of the island, left to right (Create, a button, in the middle). */
export type TabBarItem = NativeTabId | "create";
export const TAB_BAR_ITEMS: readonly TabBarItem[] = [
  "home",
  "reservations",
  "create",
  "customers",
  "menu",
];

export function slotIndex(item: TabBarItem): number {
  return TAB_BAR_ITEMS.indexOf(item);
}

export interface SafeAreaLike {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

const positive = (value: number) => (Number.isFinite(value) && value > 0 ? value : 0);

/**
 * Distance from the screen's bottom edge to the island's bottom edge.
 * iOS: just above the home indicator. Android (edge to edge): above the
 * system navigation (gesture bar or buttons), with a visible gap.
 */
export function islandBottomOffset(safeAreaBottom: number, platform: ShellPlatform): number {
  const bottom = positive(safeAreaBottom);
  if (platform === "android") {
    return bottom > 0 ? Math.round(bottom + ANDROID_NAVIGATION_GAP) : ISLAND_MIN_BOTTOM_GAP;
  }
  return Math.max(Math.round(bottom - ISLAND_SAFE_AREA_OVERLAP), ISLAND_MIN_BOTTOM_GAP);
}

export interface IslandLayout {
  /** From the screen's left edge. */
  left: number;
  width: number;
  /** From the screen's bottom edge. */
  bottom: number;
  height: number;
  slotWidth: number;
  /** The + disc and its cut-out, relative to the island. */
  create: { left: number; top: number; size: number };
  notch: { left: number; top: number; size: number };
}

export function islandLayout(
  windowWidth: number,
  safeArea: SafeAreaLike,
  platform: ShellPlatform,
): IslandLayout {
  const sideLeft = ISLAND_SIDE_MARGIN + positive(safeArea.left);
  const sideRight = ISLAND_SIDE_MARGIN + positive(safeArea.right);
  const available = Math.max(positive(windowWidth) - sideLeft - sideRight, 0);
  const width = Math.min(available, ISLAND_MAX_WIDTH);
  const left = Math.round(sideLeft + (available - width) / 2);
  const slotWidth = Math.max(width - ISLAND_PADDING * 2, 0) / TAB_BAR_ITEMS.length;
  const notchOffset = (CREATE_NOTCH_SIZE - CREATE_BUTTON_SIZE) / 2;
  return {
    left,
    width,
    bottom: islandBottomOffset(safeArea.bottom, platform),
    height: ISLAND_HEIGHT,
    slotWidth,
    create: {
      size: CREATE_BUTTON_SIZE,
      left: Math.round((width - CREATE_BUTTON_SIZE) / 2),
      top: -CREATE_BUTTON_RISE,
    },
    notch: {
      size: CREATE_NOTCH_SIZE,
      left: Math.round((width - CREATE_NOTCH_SIZE) / 2),
      top: -CREATE_BUTTON_RISE - notchOffset,
    },
  };
}

/** Frame of the stone pill behind `tab`, relative to the island. */
export function activePillFrame(
  tab: NativeTabId,
  slotWidth: number,
): { translateX: number; width: number; top: number; height: number } {
  return {
    translateX: ISLAND_PADDING + slotIndex(tab) * slotWidth + PILL_HORIZONTAL_INSET,
    width: Math.max(slotWidth - PILL_HORIZONTAL_INSET * 2, 0),
    top: ISLAND_PADDING,
    height: ISLAND_HEIGHT - ISLAND_PADDING * 2,
  };
}

export interface TabBarVisibility {
  /** The page asked for room (`chrome.tabBarHidden`: a save bar, a chat input…). */
  pageHidesTabBar: boolean;
  keyboardVisible: boolean;
  /** A dialog, drawer or sheet of the page is open (`overlay.open`). */
  overlayOpen: boolean;
}

/** The island fades out while the page asks for room, the keyboard is up or the page shows an overlay. */
export function isTabBarShown(state: TabBarVisibility): boolean {
  return !state.pageHidesTabBar && !state.keyboardVisible && !state.overlayOpen;
}

/**
 * `--louez-native-bottom-inset` of a WebView: what covers the page's bottom
 * edge. In the tabs with the island shown: the island, its gap and the +
 * rising above it (the web's `--dashboard-tabbar-h`). Otherwise the home
 * indicator or system navigation only, and nothing while the keyboard is up
 * (it covers that area).
 */
export function webViewBottomInset(params: {
  safeAreaBottom: number;
  keyboardVisible: boolean;
  tabBarShown: boolean;
  platform: ShellPlatform;
}): number {
  if (params.keyboardVisible) return 0;
  if (!params.tabBarShown) return Math.round(positive(params.safeAreaBottom));
  return (
    islandBottomOffset(params.safeAreaBottom, params.platform) + ISLAND_HEIGHT + CREATE_BUTTON_RISE
  );
}

/**
 * Android: how far above the screen's bottom a WebView ends while the
 * keyboard is up. The window does not pan for a WebView (its focused view is
 * the whole page, too tall to move into sight): ending above the keyboard,
 * the page scrolls its field into view as a browser does. React Native's
 * keyboard height leaves out the system navigation, which the keyboard covers
 * too. 0 while it is down, and on iOS, where WebKit moves the page itself.
 */
export function keyboardCover(params: {
  keyboardHeight: number;
  safeAreaBottom: number;
  platform: ShellPlatform;
}): number {
  if (params.platform !== "android") return 0;
  const keyboard = positive(params.keyboardHeight);
  return keyboard > 0 ? Math.round(keyboard + positive(params.safeAreaBottom)) : 0;
}

/** The notch's centre sits this far below the island's top edge (the web's mask: `circle 34px at 50% 6px`). */
export const NOTCH_CENTER_Y = 6;

const round2 = (value: number) => Math.round(value * 100) / 100;

/**
 * Outline of the island (a capsule) with the notch cut into its top edge
 * around the + disc, as an SVG path in the island's own coordinates.
 */
export function islandPath(width: number, height: number = ISLAND_HEIGHT): string {
  const r = height / 2;
  const notch = CREATE_NOTCH_SIZE / 2;
  const cx = width / 2;
  const half = Math.sqrt(notch * notch - NOTCH_CENTER_Y * NOTCH_CENTER_Y);
  if (width < height || cx - half < r) {
    // Too narrow for a notch: a plain capsule.
    return `M${r},0 H${round2(width - r)} A${r},${r} 0 0 1 ${round2(width - r)},${height} H${r} A${r},${r} 0 0 1 ${r},0 Z`;
  }
  return [
    `M${r},0`,
    `H${round2(cx - half)}`,
    // Under the top edge, around the disc: the long way round.
    `A${notch},${notch} 0 1 0 ${round2(cx + half)},0`,
    `H${round2(width - r)}`,
    `A${r},${r} 0 0 1 ${round2(width - r)},${height}`,
    `H${r}`,
    `A${r},${r} 0 0 1 ${r},0`,
    "Z",
  ].join(" ");
}

/** "99+" past 99, nothing at 0. */
export function badgeText(count: number): string | null {
  if (!Number.isFinite(count) || count <= 0) return null;
  return count > 99 ? "99+" : String(Math.floor(count));
}
