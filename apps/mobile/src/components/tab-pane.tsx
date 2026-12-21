import { type ReactNode, useEffect, useRef, useState } from "react";
import { Animated, Easing, StyleSheet } from "react-native";

/** Material's fade through, the incoming half: the page that leaves goes at once. */
const FADE_IN_MS = 180;

interface TabPaneProps {
  active: boolean;
  /** Fade the pane in when it becomes the active one (Android, no Reduce Motion). */
  fadeIn: boolean;
  children: ReactNode;
}

/**
 * One tab's layer in the stack of tab WebViews: shown, or only transparent,
 * out of touch and of screen readers (its WebView stays). With `fadeIn`, a
 * tab the user switches to fades in over the page's ground, never at the
 * app's first frame.
 */
export const TabPane = ({ active, fadeIn, children }: TabPaneProps) => {
  const [opacity] = useState(() => new Animated.Value(active ? 1 : 0));
  const wasActive = useRef(active);

  useEffect(() => {
    const becameActive = active && !wasActive.current;
    wasActive.current = active;
    if (becameActive && fadeIn) {
      opacity.setValue(0);
      Animated.timing(opacity, {
        toValue: 1,
        duration: FADE_IN_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
      return;
    }
    opacity.stopAnimation();
    opacity.setValue(active ? 1 : 0);
  }, [active, fadeIn, opacity]);

  return (
    <Animated.View
      pointerEvents={active ? "auto" : "none"}
      accessibilityElementsHidden={!active}
      importantForAccessibility={active ? "auto" : "no-hide-descendants"}
      style={[StyleSheet.absoluteFill, { opacity, zIndex: active ? 1 : 0 }]}
    >
      {children}
    </Animated.View>
  );
};
