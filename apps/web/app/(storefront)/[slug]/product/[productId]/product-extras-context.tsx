"use client";

import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from "react";

import { toggleExtraId } from "@/components/storefront/product/util.complementary-accessories";

interface ProductExtrasContextValue {
  selectedExtraIds: ReadonlySet<string>;
  toggleExtra: (id: string) => void;
  clearExtras: () => void;
}

const ProductExtrasContext = createContext<ProductExtrasContextValue | null>(null);

const EMPTY_SET: ReadonlySet<string> = new Set();
const NOOP = () => {};
const FALLBACK_VALUE: ProductExtrasContextValue = {
  selectedExtraIds: EMPTY_SET,
  toggleExtra: NOOP,
  clearExtras: NOOP,
};

/**
 * Shares optional accessory selection between the dedicated "Complementary
 * accessories" section and the sticky booking card on the product page.
 */
export const ProductExtrasProvider = ({ children }: { children: ReactNode }) => {
  const [selectedExtraIds, setSelectedExtraIds] = useState<ReadonlySet<string>>(() => new Set());

  const toggleExtra = useCallback((id: string) => {
    setSelectedExtraIds((current) => toggleExtraId(current, id));
  }, []);

  const clearExtras = useCallback(() => {
    setSelectedExtraIds(new Set());
  }, []);

  const value = useMemo(
    () => ({ selectedExtraIds, toggleExtra, clearExtras }),
    [selectedExtraIds, toggleExtra, clearExtras],
  );

  return <ProductExtrasContext.Provider value={value}>{children}</ProductExtrasContext.Provider>;
};

export const useProductExtras = (): ProductExtrasContextValue =>
  useContext(ProductExtrasContext) ?? FALLBACK_VALUE;
