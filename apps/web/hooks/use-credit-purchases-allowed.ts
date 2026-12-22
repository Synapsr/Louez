"use client";

import { useStoreHasPermission } from "@/contexts/store-context";
import { usePurchasesAllowed } from "@/hooks/use-purchases-allowed";

/**
 * Whether the page may offer to buy AI or SMS credits: where a purchase may be
 * offered at all, to a member who manages the store's settings, as the
 * procedures ask (`ai.createCreditTopupCheckout`, `sms.createTopupCheckout`).
 */
export function useCreditPurchasesAllowed(): boolean {
  const canManage = useStoreHasPermission("manage_settings");
  return usePurchasesAllowed() && canManage;
}
