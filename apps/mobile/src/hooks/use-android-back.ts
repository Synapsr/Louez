import { useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { BackHandler, Platform } from "react-native";

import { androidBackAction } from "../android-back";
import { isOnTabRoot } from "../navigation";
import { closeFullScreenPage, openTabRoot, showTab } from "../shell-actions";
import { flagSignal, fullScreenClosable, kindOf, tabOf, visibleScreen } from "../shell-state";
import { shellStore } from "../shell-store";
import { webViews } from "../webview-registry";

function onBackPress(): boolean {
  const state = shellStore.get();
  const screen = visibleScreen(state);
  const handle = webViews.get(screen);
  const tab = tabOf(screen);
  const action = androidBackAction({
    screen: kindOf(screen),
    tab,
    sheetOpen: state.createSheetOpen,
    overlayOpen: state.overlayOpen[screen] === true,
    canGoBack: handle?.canGoBack() ?? false,
    onTabRoot: tab ? isOnTabRoot(handle?.currentPath() ?? null, tab) : true,
    closable: fullScreenClosable(state),
  });
  switch (action) {
    case "close-overlay":
      handle?.deliver({ type: "overlay.close" });
      // The next press goes further even if the page never answers.
      shellStore.update((current) => flagSignal(current, "overlayOpen", screen, false));
      return true;
    case "page-back":
      handle?.goBack();
      return true;
    case "tab-root":
      if (tab) openTabRoot(tab);
      return true;
    case "home-tab":
      showTab("home");
      return true;
    case "close-screen":
      closeFullScreenPage();
      return true;
    case "leave-app":
      BackHandler.exitApp();
      return true;
    case "pass":
      return false;
  }
}

/**
 * Android's Back while this screen has the focus (registered on focus, so it
 * runs before the navigator's own handler): the page's overlay, its history,
 * the tab's root, Home, then the system; on a full-screen page with no way
 * back to the tabs, the app leaves (the navigator would close it).
 */
export function useAndroidBack(): void {
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== "android") return undefined;
      const subscription = BackHandler.addEventListener("hardwareBackPress", onBackPress);
      return () => subscription.remove();
    }, []),
  );
}
