import type { ReactNode } from "react";
import { Platform, RefreshControl, ScrollView, StyleSheet } from "react-native";

import { playHaptic } from "../haptics";

interface RefreshFrameProps {
  children: ReactNode;
  /** Pull to refresh may start (the page is at its top, no dialog open). */
  enabled: boolean;
  refreshing: boolean;
  onRefresh(): void;
  /** Where the spinner appears (under the status bar). */
  offset: number;
  color: string;
  background: string;
}

/**
 * Android's pull to refresh around a WebView (iOS has its own). The page
 * reports when it is at its top: anywhere else the pull is the page's scroll.
 * A tick marks the pull that went far enough, as iOS's control gives.
 */
export const RefreshFrame = ({
  children,
  enabled,
  refreshing,
  onRefresh,
  offset,
  color,
  background,
}: RefreshFrameProps) =>
  Platform.OS === "android" ? (
    <ScrollView
      style={styles.fill}
      contentContainerStyle={styles.fill}
      nestedScrollEnabled
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            playHaptic("pullRefresh");
            onRefresh();
          }}
          enabled={enabled}
          progressViewOffset={offset}
          colors={[color]}
          progressBackgroundColor={background}
        />
      }
    >
      {children}
    </ScrollView>
  ) : (
    children
  );

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
