/**
 * Whether the person folded or unfolded the chat's history panel, kept in
 * this browser only: a convenience, never needed. Storage may be missing or
 * refuse (a private window, blocked site data): the panel then follows its
 * default, and nothing breaks.
 */

const KEYS = {
  modal: "louez:ai-chat:history-panel",
  page: "louez:ai-chat:history-rail",
} as const;

export type HistoryPanelSurface = keyof typeof KEYS;

/** The person's last choice on that surface, or null when they never made one. */
export function readHistoryPanelPreference(surface: HistoryPanelSurface = "modal"): boolean | null {
  try {
    if (typeof window === "undefined") return null;
    const value = window.localStorage.getItem(KEYS[surface]);
    return value === "open" ? true : value === "closed" ? false : null;
  } catch {
    return null;
  }
}

export function writeHistoryPanelPreference(open: boolean, surface: HistoryPanelSurface = "modal") {
  try {
    window.localStorage.setItem(KEYS[surface], open ? "open" : "closed");
  } catch {
    // Not kept: the panel simply follows its default next time.
  }
}
