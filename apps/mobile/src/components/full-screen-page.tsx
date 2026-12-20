import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";

import { useAndroidBack } from "../hooks/use-android-back";
import { usePalette } from "../hooks/use-palette";
import { useStrings } from "../i18n/use-strings";
import { closeFullScreenPage } from "../shell-actions";
import { fullScreenClosable, fullScreenGone } from "../shell-state";
import { shellStore, useShell } from "../shell-store";
import { FullScreenHeader } from "./full-screen-header";
import { LouezWebView } from "./louez-web-view";

/**
 * A page that takes the whole screen over the tabs (first setup, the store
 * editor…), with a native way back when there is one. Another full-screen
 * page asked for meanwhile replaces it on this screen.
 */
export const FullScreenPage = () => {
  // The native screen this is (shell-state.ts `FullScreen.screen`).
  const [screen] = useState(() => shellStore.get().fullScreen?.screen ?? null);
  const live = useShell((state) =>
    state.fullScreen && state.fullScreen.screen === screen ? state.fullScreen : null,
  );
  // Kept while the screen leaves: the state already forgot it.
  const [shown, setShown] = useState(live);
  if (live && live !== shown) setShown(live);
  const closable = useShell(
    (state) => state.fullScreen?.screen === screen && fullScreenClosable(state),
  );
  const title = useShell((state) => state.pages["full-screen"]?.title ?? "");
  const { palette, background } = usePalette();
  const strings = useStrings();
  useAndroidBack();

  // However the screen goes (a close, the system), the shell knows; a page
  // shown on a newer screen stays.
  useEffect(
    () => () => {
      if (screen !== null) shellStore.update((state) => fullScreenGone(state, screen));
    },
    [screen],
  );

  return (
    <View style={[styles.fill, { backgroundColor: background }]}>
      <FullScreenHeader
        title={title}
        closeLabel={strings.close}
        palette={palette}
        background={background}
        onClose={closable ? () => closeFullScreenPage() : null}
      />
      {shown && <LouezWebView key={shown.path} screen="full-screen" initialPath={shown.path} />}
    </View>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
