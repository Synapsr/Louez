"use client";

import { useMemo } from "react";

import { ComplementaryAccessoriesSection } from "@/components/storefront/product/complementary-accessories-section";
import { selectComplementaryAccessories } from "@/components/storefront/product/util.complementary-accessories";
import { useCartState } from "@/contexts/cart-context";
import type { AccessoryLink } from "@/lib/storefront/storefront.types";

import { useProductExtras } from "./product-extras-context";

interface ComplementaryAccessoriesProps {
  accessories: AccessoryLink[];
  className?: string;
}

/**
 * Product-page container for optional accessories: filters out items already
 * in the cart or out of stock, and shares selection state with `BookingPanel`.
 */
export const ComplementaryAccessories = ({
  accessories,
  className,
}: ComplementaryAccessoriesProps) => {
  const { items: cartItems } = useCartState();
  const { selectedExtraIds, toggleExtra } = useProductExtras();

  const cartProductIds = useMemo(
    () => new Set(cartItems.map((item) => item.productId)),
    [cartItems],
  );
  const offerableAccessories = useMemo(
    () => selectComplementaryAccessories(accessories, cartProductIds),
    [accessories, cartProductIds],
  );

  return (
    <ComplementaryAccessoriesSection
      accessories={offerableAccessories}
      selectedIds={selectedExtraIds}
      onToggle={toggleExtra}
      className={className}
    />
  );
};
