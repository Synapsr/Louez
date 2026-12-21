import { Pressable, StyleSheet, Text } from "react-native";

import type { Palette } from "../theme";
import type { IconShape } from "./icon-shape";
import { LineIcon } from "./line-icon";

interface CreateActionRowProps {
  label: string;
  icon: readonly IconShape[];
  palette: Palette;
  /** The main action: the ink pill, as in the dashboard's header. */
  primary?: boolean;
  onPress(): void;
}

/** One choice of the Create sheet: a white pill with its hairline (ink for the main one). */
export const CreateActionRow = ({
  label,
  icon,
  palette,
  primary = false,
  onPress,
}: CreateActionRowProps) => {
  const text = primary ? palette.onInk : palette.text;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      android_ripple={{ color: primary ? palette.onInk : palette.muted, foreground: true }}
      style={({ pressed }) => [
        styles.row,
        primary
          ? { backgroundColor: palette.ink }
          : {
              backgroundColor: palette.surface,
              borderColor: palette.pillHairline,
              borderWidth: StyleSheet.hairlineWidth,
            },
        pressed && styles.pressed,
      ]}
    >
      <LineIcon
        shapes={icon}
        color={primary ? palette.onInk : palette.textMuted}
        size={20}
        viewBox={24}
        strokeWidth={2}
      />
      <Text numberOfLines={1} maxFontSizeMultiplier={1.6} style={[styles.label, { color: text }]}>
        {label}
      </Text>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  row: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    borderRadius: 24,
    overflow: "hidden",
  },
  pressed: {
    opacity: 0.85,
  },
  // The web's row: `text-body-m font-medium`.
  label: {
    flex: 1,
    fontSize: 14,
    lineHeight: 21,
    fontWeight: "500",
  },
});
