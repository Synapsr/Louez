import { useSyncExternalStore } from "react";
import { Keyboard, Platform } from "react-native";

import { isKeyboardHeightVisible } from "../keyboard";

/**
 * Whether the software keyboard is up, followed for the whole app from its
 * start: a screen mounted while a keyboard goes away (the tab bar, as the
 * sign-in page's WebView and its keyboard leave) still learns that it went.
 * iOS says so from the moment it starts showing or hiding.
 */
let keyboardUp = Keyboard.isVisible() && isKeyboardHeightVisible(Keyboard.metrics()?.height);
const listeners = new Set<() => void>();

function setKeyboardUp(up: boolean): void {
  if (up === keyboardUp) return;
  keyboardUp = up;
  for (const listener of listeners) listener();
}

Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow", (event) =>
  setKeyboardUp(isKeyboardHeightVisible(event.endCoordinates?.height)),
);
if (Platform.OS === "ios") Keyboard.addListener("keyboardWillHide", () => setKeyboardUp(false));
Keyboard.addListener("keyboardDidHide", () => setKeyboardUp(false));

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const readKeyboardUp = (): boolean => keyboardUp;

/** True while the software keyboard is up (from the moment it starts showing on iOS). */
export function useKeyboardVisible(): boolean {
  return useSyncExternalStore(subscribe, readKeyboardUp);
}
