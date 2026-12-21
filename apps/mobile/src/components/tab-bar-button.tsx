import { Pressable, StyleSheet, Text, View } from "react-native";

import type { NativeTabId } from "../bridge/protocol";
import { ISLAND_HEIGHT } from "../tab-bar-layout";
import type { Palette } from "../theme";
import { LineIcon } from "./line-icon";
import { TAB_ICON_SHAPES } from "./tab-icons.generated";

interface TabBarButtonProps {
  tab: NativeTabId;
  label: string;
  width: number;
  active: boolean;
  badge: string | null;
  palette: Palette;
  onPress(): void;
}

/** A tab of the island: the dashboard's line icon over its label, in ink when active. */
export const TabBarButton = ({
  tab,
  label,
  width,
  active,
  badge,
  palette,
  onPress,
}: TabBarButtonProps) => {
  const color = active ? palette.accent : palette.textMuted;
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      accessibilityLabel={badge ? `${label}, ${badge}` : label}
      testID={`tab-${tab}`}
      onPress={onPress}
      android_ripple={{ color: palette.muted, borderless: true, radius: 32 }}
      style={({ pressed }) => [styles.slot, { width }, pressed && styles.pressed]}
    >
      <View style={styles.icon}>
        <LineIcon
          shapes={TAB_ICON_SHAPES[tab]}
          color={color}
          size={20}
          viewBox={18}
          strokeWidth={1.5}
        />
        {badge && (
          <View style={[styles.badge, { backgroundColor: palette.badge }]}>
            <Text
              allowFontScaling={false}
              numberOfLines={1}
              style={[styles.badgeText, { color: palette.onBadge }]}
            >
              {badge}
            </Text>
          </View>
        )}
      </View>
      {/* A long name ("Reservierungen", "Strona główna") shrinks a little to fit its slot,
          as the system's own tab bars do, before it is cut. */}
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
        maxFontSizeMultiplier={1.2}
        style={[styles.label, { color }]}
      >
        {label}
      </Text>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  slot: {
    height: ISLAND_HEIGHT,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingHorizontal: 2,
  },
  pressed: {
    transform: [{ scale: 0.94 }],
  },
  icon: {
    width: 20,
    height: 20,
  },
  // The web's count badge (`size="count"`): an 18px pill, its figure at 10px.
  badge: {
    position: "absolute",
    top: -6,
    left: 13,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: {
    fontSize: 10,
    lineHeight: 12,
    fontWeight: "500",
    fontVariant: ["tabular-nums"],
    includeFontPadding: false,
  },
  label: {
    maxWidth: "100%",
    fontSize: 10,
    lineHeight: 12,
    fontWeight: "500",
    letterSpacing: 0.1,
    textAlign: "center",
  },
});
