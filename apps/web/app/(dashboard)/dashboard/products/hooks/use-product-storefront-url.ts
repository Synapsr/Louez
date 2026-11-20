"use client";

import { useCallback } from "react";

import { useStore } from "@/contexts/store-context";
import { useStorefrontUrl } from "@/hooks/use-storefront-url";

/**
 * The absolute URL of a product's storefront page, for links that open it in a
 * new tab. Only an active product has one: the storefront answers 404 to a
 * draft or an archived product.
 */
export const useProductStorefrontUrl = () => {
  const { storeSlug } = useStore();
  const { getAbsoluteUrl } = useStorefrontUrl(storeSlug);

  return useCallback(
    (productId: string) => getAbsoluteUrl(`/product/${productId}`),
    [getAbsoluteUrl],
  );
};
