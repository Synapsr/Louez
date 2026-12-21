import { Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { Insets } from "../bridge/injected";
import { type ScreenKey, kindOf } from "../shell-state";
import { useShell } from "../shell-store";
import { isTabBarShown, webViewBottomInset } from "../tab-bar-layout";
import { useKeyboardVisible } from "./use-keyboard-visible";

/**
 * What covers the page's edges (`--louez-native-top-inset` and
 * `--louez-native-bottom-inset`): the status bar, and at the bottom the home
 * indicator plus the tab bar while it shows. The full-screen page sits under
 * a native header: no status bar over it.
 */
export function useWebViewInsets(screen: ScreenKey): Insets {
  const safeArea = useSafeAreaInsets();
  const keyboardVisible = useKeyboardVisible();
  const pageHidesTabBar = useShell((state) => state.tabBarHidden[screen] === true);
  const overlayOpen = useShell((state) => state.overlayOpen[screen] === true);
  const kind = kindOf(screen);
  const tabBarShown =
    kind === "tab" && isTabBarShown({ pageHidesTabBar, keyboardVisible, overlayOpen });
  return {
    top: kind === "full-screen" ? 0 : Math.round(safeArea.top),
    bottom: webViewBottomInset({
      safeAreaBottom: safeArea.bottom,
      keyboardVisible,
      tabBarShown,
      platform: Platform.OS === "android" ? "android" : "ios",
    }),
  };
}
