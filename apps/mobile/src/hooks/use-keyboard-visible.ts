import { useEffect, useState } from "react";
import { Keyboard, Platform } from "react-native";

import { isKeyboardHeightVisible } from "../keyboard";

/** True while the software keyboard is up (from the moment it starts showing on iOS). */
export function useKeyboardVisible(): boolean {
  const [visible, setVisible] = useState(
    () => Keyboard.isVisible() && isKeyboardHeightVisible(Keyboard.metrics()?.height),
  );
  useEffect(() => {
    const show = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hide = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const subscriptions = [
      Keyboard.addListener(show, (event) =>
        setVisible(isKeyboardHeightVisible(event.endCoordinates?.height)),
      ),
      Keyboard.addListener(hide, () => setVisible(false)),
    ];
    return () => {
      for (const subscription of subscriptions) subscription.remove();
    };
  }, []);
  return visible;
}
