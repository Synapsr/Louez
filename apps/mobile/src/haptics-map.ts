/**
 * Which haptic each shell gesture and each page request (`haptics`) plays.
 * Pure (no React Native import) so it runs under `node --test`; `haptics.ts`
 * plays it.
 *
 * - iOS: UIKit feedback generators, which follow the system haptics setting.
 * - Android: `View.performHapticFeedback` constants only, which follow the
 *   system "touch feedback" setting. Never a `Vibrator` waveform: it ignores
 *   that setting and feels like a buzz, not a tap.
 */
import type { HapticStyle } from "./bridge/protocol";

export type ShellHaptic =
  /** Another tab was pressed. */
  | "tabSelect"
  /** The active tab was pressed again. */
  | "tabReselect"
  /** The + button opens the Create sheet. */
  | "createPress"
  /** An entry of the Create sheet was chosen. */
  | "createAction"
  /** A pull went past the threshold and the page reloads (Android: iOS's control plays its own). */
  | "pullRefresh";

export type HapticEvent = ShellHaptic | HapticStyle;

export type IosHaptic =
  | { kind: "selection" }
  | { kind: "impact"; style: "light" | "medium" | "heavy" }
  | { kind: "notification"; type: "success" | "warning" | "error" };

/** `AndroidHaptics` values of expo-haptics. */
export type AndroidHapticType =
  | "segment-tick"
  | "clock-tick"
  | "context-click"
  | "virtual-key"
  | "long-press"
  | "confirm"
  | "reject";

/** First Android API level of each `HapticFeedbackConstants` value. */
export const ANDROID_HAPTIC_MIN_SDK: Readonly<Record<AndroidHapticType, number>> = {
  "segment-tick": 34,
  "clock-tick": 21,
  "context-click": 23,
  "virtual-key": 1,
  "long-press": 1,
  confirm: 30,
  reject: 30,
};

export interface HapticPlan {
  ios: IosHaptic;
  /** Preferred constant first; the last one exists on every supported API level. */
  android: readonly AndroidHapticType[];
}

export const HAPTIC_PLAN: Readonly<Record<HapticEvent, HapticPlan>> = {
  tabSelect: { ios: { kind: "selection" }, android: ["segment-tick", "clock-tick", "virtual-key"] },
  tabReselect: {
    ios: { kind: "impact", style: "light" },
    android: ["context-click", "virtual-key"],
  },
  createPress: { ios: { kind: "impact", style: "medium" }, android: ["virtual-key"] },
  createAction: {
    ios: { kind: "impact", style: "light" },
    android: ["context-click", "virtual-key"],
  },
  pullRefresh: {
    ios: { kind: "impact", style: "light" },
    android: ["context-click", "virtual-key"],
  },
  selection: { ios: { kind: "selection" }, android: ["segment-tick", "clock-tick", "virtual-key"] },
  light: { ios: { kind: "impact", style: "light" }, android: ["context-click", "virtual-key"] },
  medium: { ios: { kind: "impact", style: "medium" }, android: ["virtual-key"] },
  heavy: { ios: { kind: "impact", style: "heavy" }, android: ["long-press"] },
  success: {
    ios: { kind: "notification", type: "success" },
    android: ["confirm", "context-click", "virtual-key"],
  },
  warning: { ios: { kind: "notification", type: "warning" }, android: ["reject", "long-press"] },
  error: { ios: { kind: "notification", type: "error" }, android: ["reject", "long-press"] },
};

/** The Android constant to play for `event` on API level `sdkInt`. */
export function androidHapticFor(event: HapticEvent, sdkInt: number): AndroidHapticType {
  const candidates = HAPTIC_PLAN[event].android;
  const fallback = candidates[candidates.length - 1] ?? "virtual-key";
  return candidates.find((type) => sdkInt >= ANDROID_HAPTIC_MIN_SDK[type]) ?? fallback;
}
