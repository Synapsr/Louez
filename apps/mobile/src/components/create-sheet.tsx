import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { chooseCreateAction, shareStore } from "../create-actions";
import { usePalette } from "../hooks/use-palette";
import { useStrings } from "../i18n/use-strings";
import { useShell } from "../shell-store";
import type { Palette } from "../theme";
import { CreateActionRow } from "./create-action-row";
import { LUCIDE_ICONS } from "./lucide-icons";

/** Material 3 sheet corners (Android draws the sheet itself). */
export const ANDROID_SHEET_CORNER_RADIUS = 28;

/** The sheet's ground is the dashboard's sidebar: stone by day, the page's ground at night. */
export const createSheetGround = (palette: Palette): string =>
  palette.scheme === "dark" ? palette.background : palette.muted;

/**
 * Room under the last row: the web sheet's 24px above the home indicator.
 * On iOS the system adds the home indicator's area to a sheet fitted to its
 * contents; Android's sheet runs to the screen's edge.
 */
const bottomPadding = (safeAreaBottom: number): number =>
  Platform.OS === "ios" ? 24 : Math.max(safeAreaBottom, 12) + 12;

interface CreateSheetProps {
  onClose(): void;
}

/** The Create sheet: new reservation, product or customer, and sharing the store. */
export const CreateSheet = ({ onClose }: CreateSheetProps) => {
  const { palette } = usePalette();
  const strings = useStrings();
  const safeArea = useSafeAreaInsets();
  const storeUrl = useShell((state) => state.latestPage?.storeUrl ?? null);
  const ground = createSheetGround(palette);

  return (
    <View
      style={[
        styles.root,
        Platform.OS === "android" && styles.androidSurface,
        { backgroundColor: ground, paddingBottom: bottomPadding(safeArea.bottom) },
      ]}
    >
      {Platform.OS === "android" && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={strings.close}
          onPress={onClose}
          hitSlop={8}
          style={styles.handleTarget}
        >
          <View style={[styles.handle, { backgroundColor: palette.border }]} />
        </Pressable>
      )}
      <Text
        accessibilityRole="header"
        maxFontSizeMultiplier={1.6}
        style={[styles.title, { color: palette.text }]}
      >
        {strings.create}
      </Text>
      <View style={styles.list}>
        <CreateActionRow
          primary
          label={strings.newReservation}
          icon={LUCIDE_ICONS.plus}
          palette={palette}
          onPress={() => chooseCreateAction("newReservation")}
        />
        <CreateActionRow
          label={strings.newProduct}
          icon={LUCIDE_ICONS.packagePlus}
          palette={palette}
          onPress={() => chooseCreateAction("newProduct")}
        />
        <CreateActionRow
          label={strings.newCustomer}
          icon={LUCIDE_ICONS.userPlus}
          palette={palette}
          onPress={() => chooseCreateAction("newCustomer")}
        />
        {storeUrl && (
          <>
            <View style={[styles.separator, { backgroundColor: palette.border }]} />
            <CreateActionRow
              label={strings.shareStore}
              icon={LUCIDE_ICONS.share}
              palette={palette}
              onPress={() => shareStore(storeUrl, strings.shareStore)}
            />
          </>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    paddingHorizontal: 12,
    paddingTop: Platform.OS === "ios" ? 24 : 0,
  },
  androidSurface: {
    borderTopLeftRadius: ANDROID_SHEET_CORNER_RADIUS,
    borderTopRightRadius: ANDROID_SHEET_CORNER_RADIUS,
    overflow: "hidden",
  },
  handleTarget: {
    alignSelf: "center",
    width: 48,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  handle: {
    width: 36,
    height: 5,
    borderRadius: 3,
  },
  // The web sheet's title: `text-body-m font-heavy` (14px, 560: the system font's nearest is 600).
  title: {
    fontSize: 14,
    lineHeight: 21,
    fontWeight: "600",
    paddingHorizontal: 6,
    paddingBottom: 8,
  },
  list: {
    gap: 4,
  },
  separator: {
    height: 1,
    marginHorizontal: 8,
    marginVertical: 4,
  },
});
