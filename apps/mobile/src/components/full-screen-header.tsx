import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { Palette } from "../theme";
import { LineIcon } from "./line-icon";
import { LUCIDE_ICONS } from "./lucide-icons";

interface FullScreenHeaderProps {
  closeLabel: string;
  palette: Palette;
  background: string;
  /** Null: no way back to the tabs (shell-state.ts `fullScreenClosable`), no button. */
  onClose: (() => void) | null;
}

/**
 * The top of a full-screen page: the status bar's room, and the way back to
 * the tabs. No title: each of these pages heads itself (the store editor's
 * and the stores' bars, the setup's steps, a card's title), so a second one
 * would stack over it. On the page's ground, without an edge, it reads as the
 * page's own top.
 */
export const FullScreenHeader = ({
  closeLabel,
  palette,
  background,
  onClose,
}: FullScreenHeaderProps) => {
  const safeArea = useSafeAreaInsets();
  return (
    <View style={[styles.root, { paddingTop: safeArea.top, backgroundColor: background }]}>
      {onClose && (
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
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
  },
  close: {
    width: 36,
    height: 36,
    marginVertical: 8,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: {
    opacity: 0.7,
  },
});
