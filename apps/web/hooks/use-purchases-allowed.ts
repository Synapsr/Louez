"use client";

import { useNativeApp } from "@/hooks/use-native-app";

/**
 * Whether the page may offer a purchase: a plan, pay-as-you-go, a top-up, the
 * card Louez bills. False inside the Louez app (lib/native/purchases.ts),
 * where those buttons go and the information stays.
 */
export function usePurchasesAllowed(): boolean {
  return !useNativeApp().isNativeApp;
}
