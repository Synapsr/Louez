import { useCallback, useMemo, useState } from "react";

import type { TulipPublicMode } from "@louez/types";

import { isProductInsured } from "../utils/tulip-line-insurance";

/**
 * The Tulip insurance of a reservation, product by product: each insurable
 * product of the basket is insured or not, its lines with it. In optional
 * mode the team chooses per product, or all at once; a product added later
 * takes the last « all » choice (at first, the store's default). Required
 * mode insures every insurable product, without a choice. A new reservation
 * and an edit (which starts from the choices stored) share it.
 */
export function useTulipLineInsurance({
  mode,
  defaultOptIn,
  products,
  selectedProducts,
  initialChoices,
}: {
  mode: TulipPublicMode;
  /** What an optional insurance starts at (the store's setting, or the reservation's). */
  defaultOptIn: boolean;
  products: ReadonlyArray<{ id: string; tulipInsurable?: boolean }>;
  selectedProducts: ReadonlyArray<{ productId: string | null; quantity: number }>;
  /** The choices a stored reservation already holds, per product. */
  initialChoices?: Record<string, boolean>;
}) {
  const [choices, setChoices] = useState<Record<string, boolean>>(() => initialChoices ?? {});
  const [defaultInsured, setDefaultInsured] = useState(defaultOptIn);

  const insurableProductIds = useMemo(() => {
    const insurable = new Set(
      products.filter((product) => product.tulipInsurable).map((product) => product.id),
    );
    return [
      ...new Set(
        selectedProducts
          .filter(
            (line): line is typeof line & { productId: string } =>
              line.productId !== null && line.quantity > 0 && insurable.has(line.productId),
          )
          .map((line) => line.productId),
      ),
    ];
  }, [products, selectedProducts]);

  const isInsured = useCallback(
    (productId: string) =>
      isProductInsured({
        mode,
        insurable: insurableProductIds.includes(productId),
        choice: choices[productId],
        defaultInsured,
      }),
    [choices, defaultInsured, insurableProductIds, mode],
  );

  const insuredProductIds = useMemo(
    () => insurableProductIds.filter(isInsured),
    [insurableProductIds, isInsured],
  );

  /** One product on or off; returns whether it is now insured. */
  const toggle = useCallback(
    (productId: string) => {
      const next = !isInsured(productId);
      setChoices((current) => ({ ...current, [productId]: next }));
      return next;
    },
    [isInsured],
  );

  /** Every insurable product of the basket on (or off), and the ones added next. */
  const setAll = useCallback(
    (insured: boolean) => {
      setDefaultInsured(insured);
      setChoices((current) => ({
        ...current,
        ...Object.fromEntries(insurableProductIds.map((productId) => [productId, insured])),
      }));
    },
    [insurableProductIds],
  );

  return {
    mode,
    /** The team chooses (optional mode); required mode insures without a choice. */
    canChoose: mode === "optional",
    insurableProductIds,
    insuredProductIds,
    isInsured,
    toggle,
    setAll,
  };
}
