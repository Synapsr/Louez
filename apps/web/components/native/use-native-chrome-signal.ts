"use client";

import { useEffect } from "react";

import { useMobileTabBarHidden } from "@/hooks/use-mobile-tab-bar-hidden";
import { useSaveBarVisible } from "@/hooks/use-save-bar";
import { sendShellSignal } from "@/lib/native/bridge";

import { markNativeTabBarHidden } from "./util.native-page";

/**
 * `chrome`: the native tab bar steps aside for the same reasons the web one
 * does (components/dashboard/mobile-tab-bar.tsx): a save bar on screen, or a
 * page whose own bottom bar is the useful one. `<html>` says so too, for the
 * bars that stick to the page's bottom.
 */
export function useNativeChromeSignal() {
  const saveBarVisible = useSaveBarVisible();
  const pageHidesTabBar = useMobileTabBarHidden();
  const tabBarHidden = saveBarVisible || pageHidesTabBar;

  useEffect(() => {
    sendShellSignal("chrome", { tabBarHidden });
    markNativeTabBarHidden(tabBarHidden);
    return () => markNativeTabBarHidden(false);
  }, [tabBarHidden]);
}
