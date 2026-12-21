import { useEffect } from "react";
import { AppState } from "react-native";

import { webViews } from "../webview-registry";

/** Tells every page when the app comes back, and after how long (`app.foreground`). */
export function useForegroundEvents(): void {
  useEffect(() => {
    let backgroundAt: number | null = null;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "background") {
        backgroundAt = Date.now();
        return;
      }
      if (state !== "active" || backgroundAt === null) return;
      const awaySeconds = Math.max(0, Math.round((Date.now() - backgroundAt) / 1000));
      backgroundAt = null;
      webViews.broadcast({ type: "app.foreground", awaySeconds });
    });
    return () => subscription.remove();
  }, []);
}
