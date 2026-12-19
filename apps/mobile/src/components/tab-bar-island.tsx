import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from "expo-glass-effect";
import { Platform, StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";

import { CREATE_NOTCH_SIZE, ISLAND_HEIGHT, NOTCH_CENTER_Y, islandPath } from "../tab-bar-layout";
import type { Palette } from "../theme";

/** iOS 26 Liquid Glass, read once (the system does not change while the app runs). */
const LIQUID_GLASS = (() => {
  if (Platform.OS !== "ios") return false;
  try {
    return isLiquidGlassAvailable() && isGlassEffectAPIAvailable();
  } catch {
    return false;
  }
})();

interface TabBarIslandProps {
  width: number;
  palette: Palette;
  /** The page's ground, which fills the notch over glass. */
  background: string;
}

/**
 * The island's surface: Liquid Glass on iOS 26, else the dashboard's white
 * pill with its hairline, the notch cut into its top edge around the +.
 */
export const TabBarIsland = ({ width, palette, background }: TabBarIslandProps) => {
  if (LIQUID_GLASS) {
    return (
      <>
        <GlassView
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, styles.capsule]}
          glassEffectStyle="regular"
          colorScheme={palette.scheme}
        />
        <View
          pointerEvents="none"
          style={[
            styles.notch,
            { left: (width - CREATE_NOTCH_SIZE) / 2, backgroundColor: background },
          ]}
        />
      </>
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
  capsule: {
    borderRadius: ISLAND_HEIGHT / 2,
    overflow: "hidden",
  },
  notch: {
    position: "absolute",
    top: NOTCH_CENTER_Y + 1 - CREATE_NOTCH_SIZE / 2,
    width: CREATE_NOTCH_SIZE,
    height: CREATE_NOTCH_SIZE,
    borderRadius: CREATE_NOTCH_SIZE / 2,
  },
  lift: {
    shadowColor: "#000000",
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
  },
});
