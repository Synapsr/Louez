"use client";

import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from "react";

import { type CartPeriod, useCartState } from "@/contexts/cart-context";

interface CatalogPeriodValue {
  /**
   * The visitor chose the cart's dates, while it was empty, after those the
   * catalog's address was left with: the catalog takes the cart's.
   */
  isAddressOutdated: boolean;
  /** The catalog's address carries the cart's dates again. */
  markAddressCurrent: () => void;
}

const CatalogPeriodContext = createContext<CatalogPeriodValue>({
  isAddressOutdated: false,
  markAddressCurrent: () => {},
});

/**
 * Remembers, whatever page is shown, that dates were chosen since the catalog
 * was left. Every way back to it (its saved link, a category, the browser's
 * back button) still carries the former ones, and its address wins over the
 * cart on arrival. Dates that change with lines in the cart are not a choice
 * for the catalog.
 */
export const CatalogPeriodProvider = ({ children }: { children: ReactNode }) => {
  const { period, isHydrated, isEmpty } = useCartState();
  // The last cart period seen (`undefined` until the cart is read).
  const [seenPeriod, setSeenPeriod] = useState<CartPeriod | null | undefined>();
  const [isAddressOutdated, setIsAddressOutdated] = useState(false);
  if (isHydrated && period !== seenPeriod) {
    setSeenPeriod(period);
    if (!period) setIsAddressOutdated(false);
    else if (isEmpty && seenPeriod !== undefined) setIsAddressOutdated(true);
  }

  const markAddressCurrent = useCallback(() => setIsAddressOutdated(false), []);
  const value = useMemo(
    () => ({ isAddressOutdated, markAddressCurrent }),
    [isAddressOutdated, markAddressCurrent],
  );
  return <CatalogPeriodContext.Provider value={value}>{children}</CatalogPeriodContext.Provider>;
};

export const useCatalogPeriodMemory = (): CatalogPeriodValue => useContext(CatalogPeriodContext);
