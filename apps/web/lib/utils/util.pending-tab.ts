/** A tab opened from the person's click, before the address it leads to is known. */
export interface PendingTab {
  /** Sends the tab to `url`; when the browser opened none, this tab goes there instead. */
  go: (url: string) => void;
  /** Closes the tab: there is nowhere to go. */
  close: () => void;
}

/**
 * Opens a blank tab at once, from the click itself: a tab opened only once an answer is
 * back is blocked as a popup. The tab gets no access to this page.
 */
export function openPendingTab(): PendingTab {
  const tab = window.open("about:blank", "_blank");
  if (tab) tab.opener = null;
  return {
    go: (url) => {
      if (tab) tab.location.href = url;
      else window.location.assign(url);
    },
    close: () => tab?.close(),
  };
}
