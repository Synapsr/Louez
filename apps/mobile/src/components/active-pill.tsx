import { useEffect, useRef, useState } from "react";
import { Animated, StyleSheet } from "react-native";

import type { NativeTabId } from "../bridge/protocol";
import { activePillFrame } from "../tab-bar-layout";

interface ActivePillProps {
  tab: NativeTabId;
  slotWidth: number;
  color: string;
  reduceMotion: boolean;
}

/** The stone pill behind the active tab, gliding from tab to tab (a fade with Reduce Motion). */
export const ActivePill = ({ tab, slotWidth, color, reduceMotion }: ActivePillProps) => {
  const frame = activePillFrame(tab, slotWidth);
  const [translateX] = useState(() => new Animated.Value(frame.translateX));
  const [opacity] = useState(() => new Animated.Value(1));
  const previous = useRef({ tab, slotWidth });

  useEffect(() => {
    const before = previous.current;
    previous.current = { tab, slotWidth };
    if (before.tab === tab || before.slotWidth !== slotWidth) {
      // Same tab, or the bar was resized (rotation): no movement.
      translateX.setValue(frame.translateX);
      return;
    }
    if (reduceMotion) {
      translateX.setValue(frame.translateX);
      opacity.setValue(0);
      Animated.timing(opacity, { toValue: 1, duration: 160, useNativeDriver: true }).start();
      return;
    }
    Animated.spring(translateX, {
      toValue: frame.translateX,
      useNativeDriver: true,
      speed: 22,
      bounciness: 4,
    }).start();
  }, [tab, slotWidth, frame.translateX, reduceMotion, translateX, opacity]);

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.pill,
        {
          top: frame.top,
          width: frame.width,
          height: frame.height,
          borderRadius: frame.height / 2,
          backgroundColor: color,
          opacity,
          transform: [{ translateX }],
        },
      ]}
    />
  );
};

const styles = StyleSheet.create({
  pill: { position: "absolute", left: 0 },
});
