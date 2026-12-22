import { Platform, StyleSheet, View } from "react-native";

import { NATIVE_TAB_ORDER } from "../../bridge/protocol";
import { SignedOutScreen } from "../../components/signed-out-screen";
import { TabBar } from "../../components/tab-bar";
import { TabPane } from "../../components/tab-pane";
import { TabScreen } from "../../components/tab-screen";
import { useAndroidBack } from "../../hooks/use-android-back";
import { usePalette } from "../../hooks/use-palette";
import { useReduceMotion } from "../../hooks/use-reduce-motion";
import { useTabWarmup } from "../../hooks/use-tab-warmup";
import { useShell } from "../../shell-store";

/**
 * Signed in: the four tabs (one WebView each, kept once opened or warmed)
 * under the floating tab bar. Signed out: a single WebView, no tab bar.
 *
 * The tabs are stacked here and the hidden ones are only transparent, out of
 * touch and out of VoiceOver and TalkBack. A tab navigator with
 * `detachInactiveScreens={false}` hides them with `display: "none"`, and the
 * new architecture then drops their native views: each WebView came back on
 * its first page at every tab switch.
 *
 * iOS switches tabs at once, as a tab bar controller does; Android fades the
 * new tab in (Material's fade through), unless Reduce Motion is on.
 */
const TabsLayout = () => {
  const signedOut = useShell((state) => state.mode === "signed-out");
  const activeTab = useShell((state) => state.activeTab);
  const { background } = usePalette();
  const reduceMotion = useReduceMotion();
  const fadeIn = Platform.OS === "android" && !reduceMotion;
  useAndroidBack();
  useTabWarmup();

  if (signedOut) return <SignedOutScreen />;

  return (
    <View style={[styles.root, { backgroundColor: background }]}>
      <View collapsable={false} style={styles.screens}>
        {NATIVE_TAB_ORDER.map((tab) => (
          <TabPane key={tab} active={tab === activeTab} fadeIn={fadeIn}>
            <TabScreen tab={tab} />
          </TabPane>
        ))}
      </View>
      <TabBar />
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  screens: { flex: 1, zIndex: 0 },
});

export default TabsLayout;
