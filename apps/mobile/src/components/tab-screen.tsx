import { StyleSheet, View } from "react-native";

import { NATIVE_TAB_ROOTS, type NativeTabId } from "../bridge/protocol";
import { usePalette } from "../hooks/use-palette";
import { useShell } from "../shell-store";
import { LouezWebView } from "./louez-web-view";

/**
 * A tab's screen: its WebView once the tab was opened or warmed (it then
 * stays, unless set aside before its first page), a fresh one after the
 * user or the store changed.
 */
export const TabScreen = ({ tab }: { tab: NativeTabId }) => {
  const mounted = useShell((state) => state.mountedTabs.includes(tab));
  const generation = useShell((state) => state.generations[tab]);
  const request = useShell((state) => state.requests[tab]);
  const { background } = usePalette();
  if (!mounted) return <View style={[styles.fill, { backgroundColor: background }]} />;
  return (
    <LouezWebView
      key={generation}
      screen={tab}
      initialPath={request?.path ?? NATIVE_TAB_ROOTS[tab]}
    />
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
