/**
 * What the dashboard keeps in this browser about the signed-in account: its
 * stores' and products' ids, its filters, a product draft, a demo's progress.
 * A sign-out removes it, so the next person on this device finds nothing of
 * the account. Device preferences stay: the theme, the sidebar, the AI chat's
 * panels, the online store editor's width, a prompt dismissed on this device.
 *
 * Add a key here when the dashboard starts keeping one about the account.
 */
const ACCOUNT_KEY_PREFIXES: readonly string[] = [
  // Per store and product: the tab a product page reopens on.
  "louez:product-tab:",
  // Per store: the products list's folded sections, the reservations view,
  // the planning's filters.
  "louez:products:collapsed-sections:",
  "louez:reservations-view:",
  "reservations-timeline-filters:",
  // Per demo store: the guide's progress.
  "louez-demo-guide:",
];

const ACCOUNT_KEYS: readonly string[] = [
  // The planning's folded products, by id.
  "planning-collapsed-products",
];

export function isAccountStorageKey(key: string): boolean {
  return (
    ACCOUNT_KEYS.includes(key) || ACCOUNT_KEY_PREFIXES.some((prefix) => key.startsWith(prefix))
  );
}

type SweptStorage = Pick<Storage, "length" | "key" | "removeItem">;

/**
 * Forgets the account in this browser: its keys of `localStorage`, and all of
 * this tab's `sessionStorage` (flags and drafts of the session that ends). Each
 * storage is reached on its own: one missing or refusing, whose reach throws as
 * well, leaves the other one forgotten.
 */
export function forgetAccountStorage(
  local: () => SweptStorage,
  session: () => Pick<Storage, "clear">,
): void {
  try {
    const storage = local();
    const keys: string[] = [];
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (key !== null && isAccountStorageKey(key)) keys.push(key);
    }
    for (const key of keys) storage.removeItem(key);
  } catch {
    // Blocked storage: nothing of the account was kept.
  }
  try {
    session().clear();
  } catch {
    // Blocked storage: nothing of the session was kept.
  }
}
