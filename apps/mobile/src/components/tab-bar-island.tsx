import {
  GlassContainer,
  GlassView,
  isGlassEffectAPIAvailable,
  isLiquidGlassAvailable,
} from "expo-glass-effect";
import { Platform, StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";

import { CREATE_NOTCH_SIZE, ISLAND_HEIGHT, NOTCH_CENTER_Y, islandPath } from "../tab-bar-layout";
import type { Palette } from "../theme";

/** iOS 26 Liquid Glass, read once (the system does not change while the app runs). */
export const LIQUID_GLASS = (() => {
  if (Platform.OS !== "ios") return false;
  try {
    return isLiquidGlassAvailable() && isGlassEffectAPIAvailable();
  } catch {
    return false;
  }
})();

/** How far the cut-out around the + rises above the island's top edge. */
const NOTCH_RISE = CREATE_NOTCH_SIZE / 2 - NOTCH_CENTER_Y - 1;
/** Glass shapes closer than this melt into one. */
const GLASS_MERGE_SPACING = 8;

interface TabBarIslandProps {
  width: number;
  palette: Palette;
}

/**
 * The island's surface: the dashboard's white pill with its hairline, the
 * notch cut into its top edge around the +. On iOS 26, Liquid Glass: the
 * capsule and a glass ring around the + melt into one shape (an opaque disc
 * of the page's ground would sit on the glass as a sticker).
 */
export const TabBarIsland = ({ width, palette }: TabBarIslandProps) => {
  if (LIQUID_GLASS) {
    return (
      <GlassContainer
        pointerEvents="none"
        spacing={GLASS_MERGE_SPACING}
        style={[styles.glassGroup, { width }]}
      >
        <GlassView
          pointerEvents="none"
          style={[styles.capsule, { width }]}
          glassEffectStyle="regular"
          colorScheme={palette.scheme}
        />
        <GlassView
          pointerEvents="none"
          style={[styles.ring, { left: (width - CREATE_NOTCH_SIZE) / 2 }]}
          glassEffectStyle="regular"
          colorScheme={palette.scheme}
        />
      </GlassContainer>
    );
  }
  const d = islandPath(width);
  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, styles.lift, { shadowOpacity: palette.shadowOpacity }]}
    >
      <Svg width={width} height={ISLAND_HEIGHT + 1}>
        {/* The soft lift under what floats (Android draws no shadow of a shape). */}
        {Platform.OS === "android" && (
          <Path
            d={d}
            y={1}
            fill="none"
            stroke={palette.hairline}
            strokeOpacity={0.35}
            strokeWidth={1}
          />
        )}
        <Path
          d={d}
          fill={palette.surface}
          stroke={palette.hairline}
          strokeWidth={StyleSheet.hairlineWidth}
        />
      </Svg>
    </View>
  );
};

const styles = StyleSheet.create({
  // Holds the ring rising above the island too: the glass is drawn within it.
  glassGroup: {
    position: "absolute",
    left: 0,
    top: -NOTCH_RISE,
    height: ISLAND_HEIGHT + NOTCH_RISE,
  },
  capsule: {
    position: "absolute",
    left: 0,
    top: NOTCH_RISE,
    height: ISLAND_HEIGHT,
    borderRadius: ISLAND_HEIGHT / 2,
    overflow: "hidden",
  },
  ring: {
    position: "absolute",
    top: 0,
    width: CREATE_NOTCH_SIZE,
    height: CREATE_NOTCH_SIZE,
    borderRadius: CREATE_NOTCH_SIZE / 2,
    overflow: "hidden",
  },
  lift: {
    shadowColor: "#000000",
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
  },
});
