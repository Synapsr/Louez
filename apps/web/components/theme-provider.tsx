"use client";

import * as React from "react";
import { ThemeProvider as NextThemesProvider, type ThemeProviderProps } from "next-themes";

// next-themes renders an inline <script> that sets the theme before paint. It
// only runs from the server's HTML; when the provider mounts in the browser,
// React 19 flags the script ("Encountered a script tag…"). Typed as data there,
// it is left alone; the server keeps the runnable one. The script already
// carries suppressHydrationWarning, so the differing type is not a mismatch.
const clientScriptProps =
  typeof window === "undefined" ? undefined : ({ type: "application/json" } as const);

export function ThemeProvider({ children, ...props }: React.PropsWithChildren<ThemeProviderProps>) {
  return (
    <NextThemesProvider scriptProps={clientScriptProps} {...props}>
      {children}
    </NextThemesProvider>
  );
}
