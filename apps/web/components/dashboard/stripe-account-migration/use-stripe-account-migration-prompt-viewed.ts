"use client";

import { useEffect, useRef } from "react";

import { useStore } from "@/contexts/store-context";
import type { StripeAccountMigrationSurface } from "@/lib/product-analytics/analytics-events";
import { captureStripeAccountMigrationPromptViewed } from "@/lib/product-analytics/stripe-account-migration-client";

/** Counts the offer of the store's own Stripe account as shown, once per mount. */
export const useStripeAccountMigrationPromptViewed = (surface: StripeAccountMigrationSurface) => {
  const { storeId } = useStore();
  const counted = useRef(false);

  useEffect(() => {
    if (counted.current) return;
    counted.current = true;
    captureStripeAccountMigrationPromptViewed({ storeId, surface });
  }, [storeId, surface]);
};
