"use client";

// Publishes next-themes' mode to the development editor (color-mode-bridge.ts).
// Render it inside the area's ThemeProvider. Production builds render nothing.
import { useEffect } from "react";
import { useTheme } from "next-themes";

import { publishColorMode } from "./color-mode-bridge";

function DevelopmentColorModeSource() {
  const { resolvedTheme, setTheme } = useTheme();

  useEffect(() => {
    // Before next-themes resolves, the editor reads the class itself.
    if (resolvedTheme !== "light" && resolvedTheme !== "dark") return;
    return publishColorMode({ mode: resolvedTheme, setMode: setTheme });
  }, [resolvedTheme, setTheme]);

  return null;
}

export const GraphicalColorModeSource =
  process.env.NODE_ENV === "development" ? DevelopmentColorModeSource : () => null;
