"use client";

import { useContext } from "react";

import { NativeAppContextValue } from "./native-app-provider";
import { useNativePageMotion } from "./use-native-page-motion";

/**
 * Pages slide in and out as an app's do, in the app only: the page the
 * router commits after a tapped link or a history step is animated live
 * (use-native-page-motion.ts, app/styles/native-app.css), never as a
 * snapshot, so a tap during the motion lands on what it shows. No page is
 * wrapped or remounted for it. Renders nothing.
 */
export const NativePageMotion = () => {
  const { platform } = useContext(NativeAppContextValue);
  useNativePageMotion(platform ?? "ios");
  return null;
};
