import { Tabs } from "expo-router/tabs";

import { SignedOutScreen } from "../../components/signed-out-screen";
import { TAB_ROUTES, TabBar } from "../../components/tab-bar";
import { useAndroidBack } from "../../hooks/use-android-back";
import { usePalette } from "../../hooks/use-palette";
import { useTabWarmup } from "../../hooks/use-tab-warmup";
import { useShell } from "../../shell-store";

/**
 * Signed in: the four tabs (one WebView each, kept once opened) under the
 * floating tab bar. Signed out: a single WebView, no tab bar.
 */
const TabsLayout = () => {
  const signedOut = useShell((state) => state.mode === "signed-out");
  const { background } = usePalette();
  useAndroidBack();
  useTabWarmup();

  if (signedOut) return <SignedOutScreen />;

  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      backBehavior="none"
      detachInactiveScreens={false}
      screenOptions={{
        headerShown: false,
        // Every screen renders at once; each mounts its WebView only when the
        // shell opens or warms its tab (TabScreen).
        lazy: false,
        freezeOnBlur: false,
        animation: "none",
        sceneStyle: { backgroundColor: background },
      }}
    >
      <Tabs.Screen name={TAB_ROUTES.home} />
      <Tabs.Screen name={TAB_ROUTES.reservations} />
      <Tabs.Screen name={TAB_ROUTES.customers} />
      <Tabs.Screen name={TAB_ROUTES.menu} />
    </Tabs>
  );
};

export default TabsLayout;
