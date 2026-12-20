import type { Metadata, Viewport } from "next";
import { Suspense } from "react";

import { GraphicalColorModeSource } from "@/graphical/color-mode-source";
import { GraphicalEditorRoot } from "@/graphical/editor-root";

import { DashboardLayoutContent } from "./dashboard-layout-content";

export const metadata: Metadata = {
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Louez",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  // Literal on purpose: the meta tag reads no CSS variable. Mirrors the back
  // office's `--background` (`.theme-lagon`, packages/ui/src/styles/globals.css);
  // keep the two in step by hand.
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
  ],
};

// Authentication and active-store selection are request-bound security gates.
export const instant = false;

const DashboardLayout = ({ children }: { children: React.ReactNode }) => {
  return (
    <Suspense fallback={<div className="min-h-screen bg-background" />}>
      {/* The Graphical editor, in development only (graphical/editor-root.tsx);
          the content's ThemeProvider hands it the color mode. */}
      <GraphicalEditorRoot>
        <DashboardLayoutContent>
          <GraphicalColorModeSource />
          {children}
        </DashboardLayoutContent>
      </GraphicalEditorRoot>
    </Suspense>
  );
};

export default DashboardLayout;
