import { useEffect, useState } from "react";
import { Keyboard, Platform } from "react-native";

/**
 * Android: the keyboard's height while it is up (without the system
 * navigation, as React Native reports it), 0 otherwise. iOS: always 0.
 */
export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(() =>
    Platform.OS === "android" && Keyboard.isVisible() ? (Keyboard.metrics()?.height ?? 0) : 0,
  );
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const subscriptions = [
      // Sent again when the height changes while it stays up (emoji panel).
      Keyboard.addListener("keyboardDidShow", (event) => setHeight(event.endCoordinates.height)),
      Keyboard.addListener("keyboardDidHide", () => setHeight(0)),
    ];
    return () => {
      for (const subscription of subscriptions) subscription.remove();
    };
  }, []);
  return height;
}
