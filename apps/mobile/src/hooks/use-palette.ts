import { useColorScheme } from "react-native";

import { visibleScreen } from "../shell-state";
import { useShell } from "../shell-store";
import { PALETTES, type Palette, readPageBackground } from "../theme";

export interface ShellColors {
  palette: Palette;
  /** The ground of the page on screen, around and behind the WebViews. */
  background: string;
}

/**
 * The chrome's colours follow the dashboard's theme (the last page's), or
 * the phone's before any page.
 */
export function usePalette(): ShellColors {
  const system = useColorScheme();
  const theme = useShell((state) => state.latestPage?.theme ?? null);
  const pageBackground = useShell(
    (state) => (state.pages[visibleScreen(state)] ?? state.latestPage)?.background ?? null,
  );
  const palette = PALETTES[theme ?? (system === "dark" ? "dark" : "light")];
  return { palette, background: readPageBackground(pageBackground) ?? palette.background };
}
