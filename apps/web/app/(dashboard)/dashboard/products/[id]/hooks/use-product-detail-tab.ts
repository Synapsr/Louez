"use client";

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";

import { parseAsStringLiteral, useQueryState } from "nuqs";

import {
  DEFAULT_PRODUCT_DETAIL_TAB,
  isProductDetailTab,
  PRODUCT_DETAIL_TABS,
  type ProductDetailTab,
  productTabStorageKey,
  resolveProductDetailTab,
} from "../components/util.product-detail-tab";

const listeners = new Set<() => void>();

const read = (key: string): string | null => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    // Storage can be blocked (private mode, strict settings): Réservations opens.
    return null;
  }
};

const remember = (key: string, tab: ProductDetailTab) => {
  try {
    if (window.localStorage.getItem(key) === tab) return;
    window.localStorage.setItem(key, tab);
  } catch {
    // Not kept: the product opens on Réservations next time.
  }
  for (const listener of listeners) listener();
};

const subscribe = (onChange: () => void) => {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
};

const tabParser = parseAsStringLiteral(PRODUCT_DETAIL_TABS).withOptions({
  // Replace, not push: switching tabs is not a page, Back still leaves the
  // product. Shallow: the server has nothing new to render for a tab.
  history: "replace",
  shallow: true,
  scroll: false,
});

/**
 * The product page's open tab. It lives in the URL (`?tab=pricing`), so a
 * reload or a shared link opens the same tab, and the server renders it.
 * It is also remembered per store and product in localStorage: a product
 * opened again without `?tab` (from the list, a new browser tab, tomorrow)
 * comes back on the tab it was left on. localStorage rather than
 * sessionStorage because the list is often cmd-clicked into a new browser
 * tab, which starts an empty sessionStorage; one short string per product
 * opened is all it keeps.
 *
 * A link's `?tab` wins over the memory. On a client navigation (the list's
 * links), the memory is read before the first paint; only a page loaded
 * from scratch without `?tab` renders Réservations on the server first.
 */
export const useProductDetailTab = ({
  storeId,
  productId,
}: {
  storeId: string;
  productId: string;
}) => {
  const key = productTabStorageKey(storeId, productId);
  const [fromUrl, setFromUrl] = useQueryState("tab", tabParser);
  const remembered = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => null,
  );
  const tab = resolveProductDetailTab(fromUrl, remembered);
  // A tab chosen on this visit (a click, an old `#section-*` link) is not
  // overridden by the memory, which hydration reads one render late.
  const chosen = useRef(false);

  // Whatever the URL names is the tab left last. Only a named tab is
  // written: during hydration the memory reads as empty for one render,
  // and that default must not overwrite it.
  useEffect(() => {
    if (fromUrl) remember(key, fromUrl);
  }, [key, fromUrl]);

  // A tab restored from memory goes into the URL too, so a reload keeps it.
  useEffect(() => {
    if (chosen.current || fromUrl || !isProductDetailTab(remembered)) return;
    if (remembered === DEFAULT_PRODUCT_DETAIL_TAB) return;
    void setFromUrl(remembered);
  }, [fromUrl, remembered, setFromUrl]);

  const setTab = useCallback(
    (next: ProductDetailTab) => {
      chosen.current = true;
      remember(key, next);
      void setFromUrl(next);
    },
    [key, setFromUrl],
  );

  return [tab, setTab] as const;
};
