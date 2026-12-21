import { StyleSheet, Text, View } from "react-native";

import type { Palette } from "../theme";
import { LineIcon } from "./line-icon";
import { LUCIDE_ICONS } from "./lucide-icons";

interface OfflineBannerProps {
  title: string;
  palette: Palette;
  /** Distance from the top of the screen (under the status bar). */
  top: number;
}

/** A small pill over the page while the phone is offline: the page stays usable. */
export const OfflineBanner = ({ title, palette, top }: OfflineBannerProps) => (
  <View
    pointerEvents="none"
    accessibilityLiveRegion="polite"
    style={[styles.root, { top: top + 8 }]}
  >
    <View style={[styles.pill, { backgroundColor: palette.ink }]}>
      <LineIcon
        shapes={LUCIDE_ICONS.wifiOff}
        color={palette.onInk}
        size={14}
        viewBox={24}
        strokeWidth={2}
      />
      <Text numberOfLines={1} style={[styles.text, { color: palette.onInk }]}>
        {title}
      </Text>
    </View>
  </View>
);

const styles = StyleSheet.create({
  root: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    maxWidth: "90%",
  },
  text: {
    fontSize: 13,
    fontWeight: "500",
  },
});
