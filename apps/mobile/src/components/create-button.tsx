import { useEffect, useState } from "react";
import { Animated, Pressable, StyleSheet } from "react-native";

import { CREATE_BUTTON_SIZE } from "../tab-bar-layout";
import type { Palette } from "../theme";
import { LineIcon } from "./line-icon";
import { LUCIDE_ICONS } from "./lucide-icons";

interface CreateButtonProps {
  left: number;
  top: number;
  label: string;
  open: boolean;
  palette: Palette;
  reduceMotion: boolean;
  onPress(): void;
}

/**
 * The + in the island's notch: the main action's ink disc. Its + turns into
 * a × while the Create sheet is up.
 */
export const CreateButton = ({
  left,
  top,
  label,
  open,
  palette,
  reduceMotion,
  onPress,
}: CreateButtonProps) => {
  const [turn] = useState(() => new Animated.Value(open ? 1 : 0));
  useEffect(() => {
    Animated.timing(turn, {
      toValue: open ? 1 : 0,
      duration: reduceMotion ? 0 : 300,
      useNativeDriver: true,
    }).start();
  }, [open, reduceMotion, turn]);
  const rotate = turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "45deg"] });

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ expanded: open }}
      testID="tab-create"
      onPress={onPress}
      android_ripple={{ color: palette.onInk, borderless: false, foreground: true }}
      style={({ pressed }) => [
        styles.disc,
        { left, top, backgroundColor: palette.ink },
        pressed && !reduceMotion && styles.pressed,
      ]}
    >
      <Animated.View style={{ transform: [{ rotate }] }}>
        <LineIcon
          shapes={LUCIDE_ICONS.plus}
          color={palette.onInk}
          size={24}
          viewBox={24}
          strokeWidth={2}
        />
      </Animated.View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  disc: {
    position: "absolute",
    width: CREATE_BUTTON_SIZE,
    height: CREATE_BUTTON_SIZE,
    borderRadius: CREATE_BUTTON_SIZE / 2,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    shadowColor: "#000000",
    shadowOpacity: 0.16,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  pressed: {
    transform: [{ scale: 0.94 }],
  },
});
