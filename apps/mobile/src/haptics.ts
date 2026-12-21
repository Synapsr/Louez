import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

import {
  type AndroidHapticType,
  HAPTIC_PLAN,
  type HapticEvent,
  androidHapticFor,
} from "./haptics-map";

const ANDROID: Readonly<Record<AndroidHapticType, Haptics.AndroidHaptics>> = {
  "segment-tick": Haptics.AndroidHaptics.Segment_Tick,
  "clock-tick": Haptics.AndroidHaptics.Clock_Tick,
  "context-click": Haptics.AndroidHaptics.Context_Click,
  "virtual-key": Haptics.AndroidHaptics.Virtual_Key,
  "long-press": Haptics.AndroidHaptics.Long_Press,
  confirm: Haptics.AndroidHaptics.Confirm,
  reject: Haptics.AndroidHaptics.Reject,
};

const IMPACT = {
  light: Haptics.ImpactFeedbackStyle.Light,
  medium: Haptics.ImpactFeedbackStyle.Medium,
  heavy: Haptics.ImpactFeedbackStyle.Heavy,
} as const;

const NOTIFICATION = {
  success: Haptics.NotificationFeedbackType.Success,
  warning: Haptics.NotificationFeedbackType.Warning,
  error: Haptics.NotificationFeedbackType.Error,
} as const;

const ignore = () => {};

/** Plays a haptic (see `haptics-map.ts`). Never throws. */
export function playHaptic(event: HapticEvent): void {
  if (Platform.OS === "android") {
    const sdkInt = typeof Platform.Version === "number" ? Platform.Version : 0;
    Haptics.performAndroidHapticsAsync(ANDROID[androidHapticFor(event, sdkInt)]).catch(ignore);
    return;
  }
  if (Platform.OS !== "ios") return;
  const plan = HAPTIC_PLAN[event].ios;
  if (plan.kind === "selection") Haptics.selectionAsync().catch(ignore);
  else if (plan.kind === "impact") Haptics.impactAsync(IMPACT[plan.style]).catch(ignore);
  else Haptics.notificationAsync(NOTIFICATION[plan.type]).catch(ignore);
}
