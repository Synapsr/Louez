/**
 * The shell's state and every change it goes through: which screen shows
 * (the tabs or the signed-out page), which tabs are mounted, what each page
 * reported, and where a tab is asked to go. Pure (no React Native import) so
 * it runs under `node --test`; shell-store.ts holds the live value.
 */
import {
  NATIVE_FULL_SCREEN_PATHS,
  NATIVE_TAB_ORDER,
  NATIVE_TAB_ROOTS,
  type NativeShellSignalMap,
  type NativeTabId,
  isNativeSignedOutPath,
  ownerTabForPath,
} from "./bridge/protocol";
import { type ScreenKind, isDashboardPath } from "./navigation";
import { pathOf } from "./url";

export type PageInfo = NativeShellSignalMap["page"];

/** Who reports: a tab, the signed-out page or the full-screen page. */
export type ScreenKey = NativeTabId | "signed-out" | "full-screen";

/** The tab a screen is, or null for the signed-out and full-screen pages. */
export const tabOf = (key: ScreenKey): NativeTabId | null =>
  key === "signed-out" || key === "full-screen" ? null : key;

export const kindOf = (key: ScreenKey): ScreenKind =>
  key === "signed-out" || key === "full-screen" ? key : "tab";

export interface TabRequest {
  path: string;
  /** Increases with every request, so the same page asked twice is opened twice. */
  seq: number;
}

/** A dashboard page a notification or a link asked for. */
export interface Destination {
  /** Its owner tab (null: the tab on screen, or Home after a sign-in). */
  tab: NativeTabId | null;
  path: string;
  /** The tab it was opened in, while the tabs show (null: not opened yet). */
  openedIn: NativeTabId | null;
}

export interface FullScreen {
  /** The page asked for (`/onboarding…`). */
  path: string;
  opener: NativeTabId;
  seq: number;
  /** The native screen showing it: kept when another page replaces it there. */
  screen: number;
  /** Closing it would only bring it back (`reopenGuard`): no way back to the tabs. */
  locked: boolean;
}

export interface ShellState {
  mode: "tabs" | "signed-out";
  /**
   * What the tabs know of the session: "starting" until a page confirms
   * someone is signed in (the app opens on the tabs; a signed-out session
   * then shows up as a redirect to /login), then "signed-in".
   */
  session: "starting" | "signed-in";
  /**
   * The page a notification or a link asked for, kept until its tab showed
   * it signed in: a sign-in page coming first replays it once signed in.
   */
  destination: Destination | null;
  /** The signed-out WebView's first page, and its key (a new value mounts it afresh). */
  signedOut: { path: string; generation: number };
  activeTab: NativeTabId;
  /** Tabs whose WebView exists (opened, or warmed in the background). */
  mountedTabs: readonly NativeTabId[];
  /** A new value mounts the tab's WebView afresh (a new session, a lost web engine). */
  generations: Readonly<Record<NativeTabId, number>>;
  /** Where a tab is asked to go next. */
  requests: Readonly<Partial<Record<NativeTabId, TabRequest>>>;
  pages: Readonly<Partial<Record<ScreenKey, PageInfo>>>;
  tabBarHidden: Readonly<Partial<Record<ScreenKey, boolean>>>;
  overlayOpen: Readonly<Partial<Record<ScreenKey, boolean>>>;
  atTop: Readonly<Partial<Record<ScreenKey, boolean>>>;
  /** The last page reported, whichever screen: theme, language, store. */
  latestPage: PageInfo | null;
  /** The signed-in user and store the tabs show. */
  identity: { userId: string | null; storeId: string | null } | null;
  pendingReservations: number;
  /** The full-screen page over the tabs, and the tab it was opened from. */
  fullScreen: FullScreen | null;
  /** A tab showed a dashboard page this session: there are tabs to go back to. */
  dashboardShown: boolean;
  /**
   * The tab a closed full-screen page went back to, and that page's root,
   * until the tab shows a dashboard page: the same page coming back from it
   * meanwhile was sent by the server again, and stays.
   */
  reopenGuard: { tab: NativeTabId; root: string } | null;
  createSheetOpen: boolean;
  /** A page finished loading on screen (the splash is gone, the other tabs may warm). */
  firstPageShown: boolean;
  seq: number;
}

const zeroGenerations = (): Record<NativeTabId, number> => ({
  home: 0,
  reservations: 0,
  customers: 0,
  menu: 0,
});

/** The app starts on the tabs, Home first: a signed-out session shows up as a redirect to /login. */
export function initialShellState(): ShellState {
  return {
    mode: "tabs",
    session: "starting",
    destination: null,
    signedOut: { path: "/login", generation: 0 },
    activeTab: "home",
    mountedTabs: ["home"],
    generations: zeroGenerations(),
    requests: {},
    pages: {},
    tabBarHidden: {},
    overlayOpen: {},
    atTop: {},
    latestPage: null,
    identity: null,
    pendingReservations: 0,
    fullScreen: null,
    dashboardShown: false,
    reopenGuard: null,
    createSheetOpen: false,
    firstPageShown: false,
    seq: 0,
  };
}

const mount = (tabs: readonly NativeTabId[], tab: NativeTabId) =>
  tabs.includes(tab) ? tabs : NATIVE_TAB_ORDER.filter((t) => t === tab || tabs.includes(t));

function forget<T>(record: Readonly<Partial<Record<ScreenKey, T>>>, keys: readonly ScreenKey[]) {
  const next = { ...record };
  for (const key of keys) delete next[key];
  return next;
}

/** Shows a tab (mounting it the first time). */
export function selectTab(state: ShellState, tab: NativeTabId): ShellState {
  if (state.mode !== "tabs") return state;
  return { ...state, activeTab: tab, mountedTabs: mount(state.mountedTabs, tab) };
}

/** Mounts a tab in the background (warmup). */
export function warmTab(state: ShellState, tab: NativeTabId): ShellState {
  if (state.mode !== "tabs" || state.mountedTabs.includes(tab)) return state;
  return { ...state, mountedTabs: mount(state.mountedTabs, tab) };
}

/**
 * A tab behind the screen never showed its first page: its load was refused
 * (it would have acted over the screen in use, navigation.ts
 * `guardDecision`). It goes; shown again, it starts over at its root. The
 * tab on screen (under the full-screen page, say) stays.
 */
export function setAsideTab(state: ShellState, tab: NativeTabId): ShellState {
  if (state.mode !== "tabs" || tab === state.activeTab || !state.mountedTabs.includes(tab)) {
    return state;
  }
  const requests = { ...state.requests };
  delete requests[tab];
  return {
    ...state,
    mountedTabs: state.mountedTabs.filter((mounted) => mounted !== tab),
    requests,
    pages: forget(state.pages, [tab]),
    overlayOpen: forget(state.overlayOpen, [tab]),
    tabBarHidden: forget(state.tabBarHidden, [tab]),
    atTop: forget(state.atTop, [tab]),
  };
}

/** Opens a dashboard page in a tab (its owner, or the tab on screen when it has none) and shows it. */
export function openInTab(state: ShellState, tab: NativeTabId | null, path: string): ShellState {
  if (state.mode !== "tabs") return state;
  const target = tab ?? state.activeTab;
  const seq = state.seq + 1;
  return {
    ...state,
    seq,
    activeTab: target,
    mountedTabs: mount(state.mountedTabs, target),
    requests: { ...state.requests, [target]: { path, seq } },
  };
}

/**
 * A notification or a link asks for a dashboard page: opened at once when
 * the tabs show, and kept until its tab shows it signed in (or replayed
 * after the sign-in, `enterTabs`).
 */
export function openDestination(
  state: ShellState,
  tab: NativeTabId | null,
  path: string,
): ShellState {
  if (state.mode !== "tabs") {
    // Not a dashboard page (the account deletion confirmation): the sign-in
    // WebView shows it now, and the page asks for the sign-in it needs.
    if (!isDashboardPath(pathOf(path))) {
      return {
        ...state,
        destination: null,
        signedOut: { path, generation: state.signedOut.generation + 1 },
      };
    }
    return { ...state, destination: { tab, path, openedIn: null } };
  }
  const opened = openInTab(state, tab, path);
  return { ...opened, destination: { tab, path, openedIn: opened.activeTab } };
}

/**
 * Whether the end of these tabs takes the pages' storage with it: only a
 * session a page confirmed. At launch, before any page did, a sign-in page
 * coming first ends no session, and the storage keeps the sign-in in
 * progress (the address a code went to before the phone closed the app).
 */
export function hasSessionToForget(state: ShellState): boolean {
  return state.mode === "tabs" && state.session === "signed-in";
}

/** A page of `key` showed signed in: the session is known, and a destination opened there was shown. */
function confirmSession(state: ShellState, key: ScreenKey): ShellState {
  const shown = state.destination !== null && state.destination.openedIn === key;
  if (state.session === "signed-in" && !shown) return state;
  return { ...state, session: "signed-in", destination: shown ? null : state.destination };
}

/**
 * A dashboard page (`/dashboard…`) finished loading in a tab or the
 * full-screen page, with no error: the server let the user in, which a
 * dashboard without shell signals says no other way.
 */
export function dashboardLoaded(
  state: ShellState,
  key: ScreenKey,
  page: string | null,
): ShellState {
  if (state.mode !== "tabs" || key === "signed-out" || page === null) return state;
  if (!isDashboardPath(pathOf(page))) return state;
  const confirmed = confirmSession(state, key);
  if (key === "full-screen") return confirmed;
  // A tab of its own: the tabs have something to show, and that tab got past any redirect.
  const reopenGuard = confirmed.reopenGuard?.tab === key ? null : confirmed.reopenGuard;
  if (confirmed.dashboardShown && reopenGuard === confirmed.reopenGuard) return confirmed;
  return { ...confirmed, dashboardShown: true, reopenGuard };
}

/** Mounts a tab's WebView afresh, at its root. */
export function reloadTabs(state: ShellState, tabs: readonly NativeTabId[]): ShellState {
  if (tabs.length === 0) return state;
  const generations = { ...state.generations };
  const requests = { ...state.requests };
  for (const tab of tabs) {
    generations[tab] += 1;
    delete requests[tab];
  }
  return {
    ...state,
    generations,
    requests,
    pages: forget(state.pages, tabs),
    overlayOpen: forget(state.overlayOpen, tabs),
    tabBarHidden: forget(state.tabBarHidden, tabs),
    atTop: forget(state.atTop, tabs),
  };
}

/** The last page without its account (who, which store, where): only its look stays. */
function withoutAccount(page: PageInfo | null): PageInfo | null {
  if (!page) return null;
  const { theme, locale, background } = page;
  const account = { signedIn: false, userId: null, storeId: null, storeUrl: null };
  return { path: "", title: "", ...account, theme, locale, background };
}

/**
 * The session ended (a signed-out page showed up, or a page said so): the
 * tabs go away and a single WebView shows `path`. A destination not shown
 * yet stays, for after the sign-in. The last page keeps only its look (the
 * theme and language of the sign-in page until it reports itself).
 */
export function enterSignedOut(state: ShellState, path: string): ShellState {
  // Every tab finds out on its own (warm tabs too): the first one decides.
  if (state.mode === "signed-out") return state;
  const generations = { ...state.generations };
  for (const tab of NATIVE_TAB_ORDER) generations[tab] += 1;
  // A link's page that is not the dashboard's (the account deletion
  // confirmation) opens in the sign-in WebView itself: its page keeps what
  // the link carried while it asks for the sign-in, then shows again.
  const opensSignedOut =
    state.destination !== null && !isDashboardPath(pathOf(state.destination.path));
  return {
    ...state,
    mode: "signed-out",
    session: "starting",
    destination: opensSignedOut
      ? null
      : state.destination && { ...state.destination, openedIn: null },
    signedOut: {
      path: opensSignedOut && state.destination ? state.destination.path : path,
      generation: state.signedOut.generation + 1,
    },
    activeTab: "home",
    mountedTabs: [],
    generations,
    requests: {},
    pages: {},
    tabBarHidden: {},
    overlayOpen: {},
    atTop: {},
    latestPage: withoutAccount(state.latestPage),
    identity: null,
    pendingReservations: 0,
    fullScreen: null,
    dashboardShown: false,
    reopenGuard: null,
    createSheetOpen: false,
  };
}

/**
 * The signed-out WebView reached a dashboard page (`/dashboard…`): the tabs
 * come back, with that page opened in its tab, or the destination a
 * notification or a link asked for meanwhile. Other pages (the first setup
 * of a new account) stay in the signed-out WebView.
 */
export function enterTabs(state: ShellState, path: string): ShellState {
  if (state.mode === "tabs" || !isDashboardPath(pathOf(path))) return state;
  const page = state.destination?.path ?? path;
  const owner = state.destination?.tab ?? ownerTabForPath(pathOf(page)) ?? "home";
  const seq = state.seq + 1;
  const atRoot = pathOf(page) === NATIVE_TAB_ROOTS[owner] && !/[?#]/.test(page);
  return {
    ...state,
    seq,
    mode: "tabs",
    session: "signed-in",
    destination: null,
    activeTab: owner,
    mountedTabs: [owner],
    requests: atRoot ? {} : { [owner]: { path: page, seq } },
    pages: {},
  };
}

/** The tabs the user or the store changed in: every other mounted tab reloads. */
function identityReloads(state: ShellState, key: ScreenKey, page: PageInfo): NativeTabId[] {
  if (!state.identity || !page.signedIn) return [];
  if (state.identity.userId === page.userId && state.identity.storeId === page.storeId) return [];
  return state.mountedTabs.filter((tab) => tab !== key);
}

/**
 * Whether a page saying nobody is signed in closes the tabs. The screen on
 * top decides. A tab behind it (a warmup, a tab left open) only does on a
 * signed-out page, or when the screen on top said the same: a page that
 * could not read the session (a brief database error) never closes what the
 * user is doing in another one.
 */
function closesTheTabs(state: ShellState, key: ScreenKey, page: PageInfo): boolean {
  if (isNativeSignedOutPath(pathOf(page.path))) return true;
  const top = visibleScreen(state);
  return key === top || state.pages[top]?.signedIn === false;
}

/** A page reported itself (`page` signal). */
export function pageSignal(state: ShellState, key: ScreenKey, page: PageInfo): ShellState {
  if (state.mode === "signed-out") {
    if (key !== "signed-out") return state;
    const next = { ...state, pages: { ...state.pages, [key]: page }, latestPage: page };
    if (!page.signedIn) return next;
    const tabs = enterTabs(next, page.path);
    return tabs === next
      ? next
      : { ...tabs, identity: { userId: page.userId, storeId: page.storeId } };
  }
  if (key === "signed-out") return state;
  if (!page.signedIn) {
    // Kept for its screen (its title, its colour), not as the session.
    if (!closesTheTabs(state, key, page))
      return { ...state, pages: { ...state.pages, [key]: page } };
    const path = isNativeSignedOutPath(pathOf(page.path)) ? page.path : "/login";
    return enterSignedOut({ ...state, latestPage: page }, path);
  }
  const reloaded = confirmSession(reloadTabs(state, identityReloads(state, key, page)), key);
  return {
    ...reloaded,
    pages: { ...reloaded.pages, [key]: page },
    latestPage: page,
    identity: { userId: page.userId, storeId: page.storeId },
  };
}

type FlagSignal = "tabBarHidden" | "overlayOpen" | "atTop";

/** `chrome`, `overlay` and `scroll` signals, per screen. */
export function flagSignal(
  state: ShellState,
  flag: FlagSignal,
  key: ScreenKey,
  value: boolean,
): ShellState {
  if (state[flag][key] === value) return state;
  return { ...state, [flag]: { ...state[flag], [key]: value } };
}

/** A new document started in a screen: what its previous page reported no longer holds. */
export function documentStarted(state: ShellState, key: ScreenKey): ShellState {
  if (
    state.overlayOpen[key] === undefined &&
    state.tabBarHidden[key] === undefined &&
    state.atTop[key] === undefined
  ) {
    return state;
  }
  return {
    ...state,
    overlayOpen: forget(state.overlayOpen, [key]),
    tabBarHidden: forget(state.tabBarHidden, [key]),
    atTop: forget(state.atTop, [key]),
  };
}

export function badgeSignal(state: ShellState, count: number): ShellState {
  return state.pendingReservations === count ? state : { ...state, pendingReservations: count };
}

/** The full-screen root a page is under (`/onboarding` for `/onboarding/store`), or null. */
function fullScreenRoot(page: string): string | null {
  const path = pathOf(page);
  return (
    NATIVE_FULL_SCREEN_PATHS.find((root) => path === root || path.startsWith(`${root}/`)) ?? null
  );
}

/**
 * Shows a full-screen page over the tabs, or in place of the one shown (on
 * the same native screen). It comes back locked, as closing it would loop,
 * when it is the page a closed one went back to sends right away
 * (`reopenGuard`), or the setup a tab was sent to with no touch from the
 * user (`prompted` false): the server's redirect from a store not set up
 * yet, which the tab finished loading first and so counted as shown.
 */
export function openFullScreen(
  state: ShellState,
  path: string,
  opener: NativeTabId | null,
  prompted = true,
): ShellState {
  if (state.mode !== "tabs") return state;
  const seq = state.seq + 1;
  const from = opener ?? state.activeTab;
  const guard = state.reopenGuard;
  const root = fullScreenRoot(path);
  const locked =
    (guard !== null && guard.tab === from && guard.root === root) ||
    (!prompted && root === "/onboarding");
  return {
    ...state,
    seq,
    reopenGuard: null,
    fullScreen: { path, opener: from, seq, screen: state.fullScreen?.screen ?? seq, locked },
  };
}

/**
 * Back to the tabs. `reopening`: the tab under it loads again, and a page
 * it sends back to the same full-screen page before showing its own stays
 * locked (`openFullScreen`).
 */
export function closeFullScreen(
  state: ShellState,
  reopening: { tab: NativeTabId; path: string } | null = null,
): ShellState {
  if (!state.fullScreen) return state;
  const root = reopening ? fullScreenRoot(reopening.path) : null;
  return {
    ...state,
    fullScreen: null,
    reopenGuard: reopening && root ? { tab: reopening.tab, root } : null,
    pages: forget(state.pages, ["full-screen"]),
    overlayOpen: forget(state.overlayOpen, ["full-screen"]),
    tabBarHidden: forget(state.tabBarHidden, ["full-screen"]),
    atTop: forget(state.atTop, ["full-screen"]),
  };
}

/** The native screen `screen` went away (a close, a swipe, the system): the page it showed is gone. */
export function fullScreenGone(state: ShellState, screen: number): ShellState {
  return state.fullScreen?.screen === screen ? closeFullScreen(state) : state;
}

/**
 * Whether the full-screen page offers a way back to the tabs. Not when it
 * is locked, nor on the first setup before any tab showed a dashboard page
 * (a new account, a store not set up yet): every tab would send back to it.
 */
export function fullScreenClosable(state: ShellState): boolean {
  const page = state.fullScreen;
  if (!page || page.locked) return false;
  if (state.dashboardShown) return true;
  return fullScreenRoot(state.pages["full-screen"]?.path || page.path) !== "/onboarding";
}

export function pageShown(state: ShellState): ShellState {
  return state.firstPageShown ? state : { ...state, firstPageShown: true };
}

export function setCreateSheetOpen(state: ShellState, open: boolean): ShellState {
  return state.createSheetOpen === open ? state : { ...state, createSheetOpen: open };
}

/** The screen on top: the full-screen page, the signed-out page or the active tab. */
export function visibleScreen(state: ShellState): ScreenKey {
  if (state.mode === "signed-out") return "signed-out";
  return state.fullScreen ? "full-screen" : state.activeTab;
}
