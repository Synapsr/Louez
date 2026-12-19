import type { BottomTabBarProps } from "expo-router/tabs";
import { useEffect, useState } from "react";
import { Animated, Platform, StyleSheet, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { NativeTabId } from "../bridge/protocol";
import { useKeyboardVisible } from "../hooks/use-keyboard-visible";
import { usePalette } from "../hooks/use-palette";
import { useReduceMotion } from "../hooks/use-reduce-motion";
import { useStrings } from "../i18n/use-strings";
import { pressTabBarItem } from "../shell-actions";
import { useShell } from "../shell-store";
import {
  CREATE_BUTTON_RISE,
  ISLAND_HEIGHT,
  ISLAND_PADDING,
  TAB_BAR_ITEMS,
  badgeText,
  isTabBarShown,
  islandLayout,
} from "../tab-bar-layout";
import { ActivePill } from "./active-pill";
import { CreateButton } from "./create-button";
import { TabBarButton } from "./tab-bar-button";
import { TabBarIsland } from "./tab-bar-island";

/** Expo Router route of each tab (src/app/(tabs)). */
export const TAB_ROUTES: Readonly<Record<NativeTabId, string>> = {
  home: "index",
  reservations: "reservations",
  customers: "customers",
  menu: "menu",
};

/**
 * The floating island of the dashboard's phone tab bar, drawn natively over
 * the pages: four tabs and the + in its notch. It fades out while the page
 * asks for room, shows a dialog, or the keyboard is up.
 */
export const TabBar = ({ state, navigateToTab }: BottomTabBarProps) => {
  const activeTab = useShell((shell) => shell.activeTab);
  const pageHidesTabBar = useShell((shell) => shell.tabBarHidden[shell.activeTab] === true);
  const overlayOpen = useShell((shell) => shell.overlayOpen[shell.activeTab] === true);
  const pending = useShell((shell) => shell.pendingReservations);
  const createOpen = useShell((shell) => shell.createSheetOpen);
  const keyboardVisible = useKeyboardVisible();
  const reduceMotion = useReduceMotion();
  const { palette, background } = usePalette();
  const strings = useStrings();
  const { width } = useWindowDimensions();
  const safeArea = useSafeAreaInsets();
  const layout = islandLayout(width, safeArea, Platform.OS === "android" ? "android" : "ios");
  const shown = isTabBarShown({ pageHidesTabBar, keyboardVisible, overlayOpen });

  // The shell decides the tab; the navigator follows.
  const focusedRoute = state.routes[state.index]?.name;
  const targetKey = state.routes.find((route) => route.name === TAB_ROUTES[activeTab])?.key;
  useEffect(() => {
    if (focusedRoute !== TAB_ROUTES[activeTab] && targetKey) navigateToTab(targetKey);
  }, [activeTab, focusedRoute, targetKey, navigateToTab]);

  const [opacity] = useState(() => new Animated.Value(1));
  useEffect(() => {
    Animated.timing(opacity, {
      toValue: shown ? 1 : 0,
      duration: shown ? 180 : 120,
      useNativeDriver: true,
    }).start();
  }, [shown, opacity]);

  const labels: Readonly<Record<NativeTabId, string>> = {
    home: strings.home,
    reservations: strings.reservations,
    customers: strings.customers,
    menu: strings.menu,
  };

  return (
    <Animated.View
      pointerEvents={shown ? "box-none" : "none"}
      accessibilityElementsHidden={!shown}
      importantForAccessibility={shown ? "auto" : "no-hide-descendants"}
      style={[styles.root, { opacity, height: layout.bottom + ISLAND_HEIGHT + CREATE_BUTTON_RISE }]}
    >
      <View
        pointerEvents="box-none"
        style={[styles.frame, { left: layout.left, width: layout.width, bottom: layout.bottom }]}
      >
        <View style={[styles.island, { width: layout.width }]}>
          <TabBarIsland width={layout.width} palette={palette} background={background} />
          <ActivePill
            tab={activeTab}
            slotWidth={layout.slotWidth}
            color={palette.muted}
            reduceMotion={reduceMotion}
          />
          <View accessibilityRole="tablist" style={styles.row}>
            {TAB_BAR_ITEMS.map((item) =>
              item === "create" ? (
                // Under the disc: also the +, for a thumb that lands low.
                <View key={item} style={{ width: layout.slotWidth }} />
              ) : (
                <TabBarButton
                  key={item}
                  tab={item}
                  label={labels[item]}
                  width={layout.slotWidth}
                  active={activeTab === item}
                  badge={item === "reservations" ? badgeText(pending) : null}
                  palette={palette}
                  onPress={() => pressTabBarItem(item)}
                />
              ),
            )}
          </View>
        </View>
        <CreateButton
          left={layout.create.left}
          top={0}
          label={strings.create}
          open={createOpen}
          palette={palette}
          reduceMotion={reduceMotion}
          onPress={() => pressTabBarItem("create")}
        />
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  root: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
  },
  // Includes the rise of the +: on Android a touch outside a parent never reaches its child.
  frame: {
    position: "absolute",
    height: ISLAND_HEIGHT + CREATE_BUTTON_RISE,
  },
  island: {
    position: "absolute",
    top: CREATE_BUTTON_RISE,
    height: ISLAND_HEIGHT,
  },
  row: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    paddingHorizontal: ISLAND_PADDING,
  },
});
