/**
 * The Create sheet's choices: the same entries, in the same order, as the
 * dashboard's own (apps/web/components/dashboard/mobile-tab-bar.tsx).
 */
import { router } from "expo-router";
import { Platform, Share } from "react-native";

import type { NativeTabId } from "./bridge/protocol";
import { playHaptic } from "./haptics";
import { openPageInTab } from "./shell-actions";
import { shellStore } from "./shell-store";

export type CreateActionId = "newReservation" | "newProduct" | "newCustomer";

export const CREATE_ACTIONS: readonly {
  id: CreateActionId;
  tab: NativeTabId | null;
  path: string;
}[] = [
  {
    id: "newReservation",
    tab: "reservations",
    // The dashboard's own source for this entry (reservation analytics).
    path: "/dashboard/reservations/new?source=dashboard_header",
  },
  // Products have no tab: the form opens in the tab on screen.
  { id: "newProduct", tab: null, path: "/dashboard/products/new" },
  { id: "newCustomer", tab: "customers", path: "/dashboard/customers/new" },
];

export function chooseCreateAction(id: CreateActionId): void {
  const action = CREATE_ACTIONS.find((entry) => entry.id === id);
  if (!action) return;
  playHaptic("createAction");
  openPageInTab(action.tab, action.path);
}

/** The store's public address in the share sheet, once the Create sheet is gone. */
export function shareStore(url: string, title: string): void {
  playHaptic("createAction");
  if (router.canGoBack()) router.back();
  // iOS presents nothing while a sheet is still leaving.
  setTimeout(
    () => {
      Share.share(Platform.OS === "ios" ? { url } : { message: url, title }, {
        dialogTitle: title,
        subject: title,
      }).catch(() => {});
    },
    Platform.OS === "ios" ? 450 : 0,
  );
}

/** The public storefront of the store on screen, when it has one. */
export const currentStoreUrl = (): string | null => shellStore.get().latestPage?.storeUrl ?? null;
