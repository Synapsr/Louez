"use client";

import { useEffect } from "react";

import { useMobileTabBarHidden } from "@/hooks/use-mobile-tab-bar-hidden";
import { useSaveBarVisible } from "@/hooks/use-save-bar";
import { sendShellSignal } from "@/lib/native/bridge";

/**
 * `chrome`: the native tab bar steps aside for the same reasons the web one
 * does (components/dashboard/mobile-tab-bar.tsx): a save bar on screen, or a
 * page whose own bottom bar is the useful one.
 */
export function useNativeChromeSignal() {
  const saveBarVisible = useSaveBarVisible();
  const pageHidesTabBar = useMobileTabBarHidden();
  const tabBarHidden = saveBarVisible || pageHidesTabBar;

  useEffect(() => {
    sendShellSignal("chrome", { tabBarHidden });
  }, [tabBarHidden]);
}
