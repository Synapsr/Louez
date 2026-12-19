import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { Platform } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { clearTransferFiles } from "../bridge/files";
import { ANDROID_SHEET_CORNER_RADIUS } from "../components/create-sheet";
import { useForegroundEvents } from "../hooks/use-foreground-events";
import { usePalette } from "../hooks/use-palette";
import { setUpNotifications } from "../push";
import { watchPendingPage } from "../shell-actions";
import { pageShown } from "../shell-state";
import { shellStore, useShell } from "../shell-store";

// The splash stays until the first page is on screen.
SplashScreen.preventAutoHideAsync().catch(() => {});

/** Longest the splash waits for a first page (a slow network): then the page shows as it loads. */
const SPLASH_TIMEOUT_MS = 8000;

const Shell = () => {
  const { palette, background } = usePalette();
  const firstPageShown = useShell((state) => state.firstPageShown);

  useEffect(() => {
    if (firstPageShown) SplashScreen.hideAsync().catch(() => {});
  }, [firstPageShown]);

  useEffect(() => {
    const timer = setTimeout(() => shellStore.update(pageShown), SPLASH_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    // Files of an earlier run (the app was closed mid-transfer).
    clearTransferFiles();
    const stopNotifications = setUpNotifications();
    const stopPending = watchPendingPage();
    return () => {
      stopNotifications();
      stopPending();
    };
  }, []);

  useForegroundEvents();

  return (
    <>
      <StatusBar style={palette.scheme === "dark" ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: background },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ animation: "none", freezeOnBlur: false }} />
        <Stack.Screen
          name="create"
          options={{
            presentation: "formSheet",
            sheetAllowedDetents: "fitToContents",
            sheetGrabberVisible: true,
            gestureEnabled: true,
            // Android: the sheet is transparent and draws its own rounded surface.
            ...(Platform.OS === "android"
              ? {
                  sheetCornerRadius: ANDROID_SHEET_CORNER_RADIUS,
                  contentStyle: { backgroundColor: "transparent" },
                }
              : { contentStyle: { backgroundColor: palette.muted } }),
          }}
        />
        <Stack.Screen
          name="page"
          options={{
            presentation: "fullScreenModal",
            animation: "slide_from_bottom",
            gestureEnabled: false,
          }}
        />
      </Stack>
    </>
  );
};

const RootLayout = () => (
  <SafeAreaProvider>
    <Shell />
  </SafeAreaProvider>
);

export default RootLayout;
