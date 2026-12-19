import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";

import { useAndroidBack } from "../hooks/use-android-back";
import { usePalette } from "../hooks/use-palette";
import { useStrings } from "../i18n/use-strings";
import { closeFullScreenPage } from "../shell-actions";
import { closeFullScreen } from "../shell-state";
import { shellStore, useShell } from "../shell-store";
import { FullScreenHeader } from "./full-screen-header";
import { LouezWebView } from "./louez-web-view";

/**
 * A page that takes the whole screen over the tabs (first setup, the store
 * editor…), with a native way back.
 */
export const FullScreenPage = () => {
  // Read once: while the screen leaves, the state already forgot it.
  const [opened] = useState(() => shellStore.get().fullScreen);
  const title = useShell((state) => state.pages["full-screen"]?.title ?? "");
  const { palette, background } = usePalette();
  const strings = useStrings();
  useAndroidBack();

  // However the screen goes (a swipe, the system), the shell knows.
  useEffect(() => () => shellStore.update(closeFullScreen), []);

  return (
    <View style={[styles.fill, { backgroundColor: background }]}>
      <FullScreenHeader
        title={title}
        closeLabel={strings.close}
        palette={palette}
        background={background}
        onClose={() => closeFullScreenPage()}
      />
      {opened && <LouezWebView key={opened.seq} screen="full-screen" initialPath={opened.path} />}
    </View>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
