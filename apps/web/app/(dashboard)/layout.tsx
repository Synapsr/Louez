import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { GraphicalColorModeSource } from "@/graphical/color-mode-source";
import { GraphicalEditorRoot } from "@/graphical/editor-root";
import { getAppName } from "@/lib/instance-branding";

import { DashboardLayoutContent } from "./dashboard-layout-content";

// Read at request time, so the prebuilt image honors LOUEZ_INSTANCE_NAME.
export async function generateMetadata(): Promise<Metadata> {
  await connection();
  return {
    manifest: "/manifest.webmanifest",
    appleWebApp: {
      capable: true,
      title: getAppName(),
      statusBarStyle: "default",
    },
  };
}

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
