import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { Palette } from "../theme";
import { LineIcon } from "./line-icon";
import { LUCIDE_ICONS } from "./lucide-icons";

interface FullScreenHeaderProps {
  title: string;
  closeLabel: string;
  palette: Palette;
  background: string;
  /** Null: no way back to the tabs (shell-state.ts `fullScreenClosable`), no button. */
  onClose: (() => void) | null;
}

/** The bar over a full-screen page: the way back to the tabs, and the page's title. */
export const FullScreenHeader = ({
  title,
  closeLabel,
  palette,
  background,
  onClose,
}: FullScreenHeaderProps) => {
  const safeArea = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.root,
        {
          paddingTop: safeArea.top,
          backgroundColor: background,
          borderBottomColor: palette.hairline,
        },
      ]}
    >
      {onClose ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={closeLabel}
          testID="full-screen-close"
          onPress={onClose}
          hitSlop={8}
          android_ripple={{ color: palette.muted, borderless: true, radius: 22 }}
          style={({ pressed }) => [
            styles.close,
            { backgroundColor: palette.muted },
            pressed && styles.pressed,
          ]}
        >
          <LineIcon
            shapes={LUCIDE_ICONS.close}
            color={palette.text}
            size={20}
            viewBox={24}
            strokeWidth={2}
          />
        </Pressable>
      ) : (
        <View style={styles.side} />
      )}
      <Text
        numberOfLines={1}
        accessibilityRole="header"
        style={[styles.title, { color: palette.text }]}
      >
        {title}
      </Text>
      <View style={styles.side} />
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingBottom: 8,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  close: {
    width: 36,
    height: 36,
    marginTop: 8,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: {
    opacity: 0.7,
  },
  title: {
    flex: 1,
    marginTop: 8,
    fontSize: 16,
    lineHeight: 21,
    fontWeight: "600",
    textAlign: "center",
  },
  side: {
    width: 36,
  },
});
