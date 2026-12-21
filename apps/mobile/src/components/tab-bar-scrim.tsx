import { StyleSheet, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

interface TabBarScrimProps {
  /** The page's ground, which the page fades into. */
  color: string;
}

/**
 * The page fading out at the foot of the screen, under the island, as on the
 * web's tab bar: its ground, opaque at the bottom edge, 90% a little above
 * the middle, clear at the top (the web's mask, `linear-gradient(to top, #000,
 * rgb(0 0 0 / 0.9) 55%, transparent)`).
 */
export const TabBarScrim = ({ color }: TabBarScrimProps) => (
  <View pointerEvents="none" style={StyleSheet.absoluteFill}>
    <Svg width="100%" height="100%">
      <Defs>
        <LinearGradient id="tab-bar-scrim" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={color} stopOpacity={0} />
          <Stop offset="0.45" stopColor={color} stopOpacity={0.9} />
          <Stop offset="1" stopColor={color} stopOpacity={1} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#tab-bar-scrim)" />
    </Svg>
  </View>
);
