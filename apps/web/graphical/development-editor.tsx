"use client";

// Loaded only in development (editor-root.tsx): the guarded shell that loads
// the editor adapter and keeps the app on screen if it fails.
import type { ReactNode } from "react";
import { GraphicalEditorLoader } from "@graphical/editor/loader";

type HostProps = { children: ReactNode; route: string };

const loadEditor = async () => ({
  GraphicalInstalledEditor: (await import("./installed-editor")).default,
});

export default function DevelopmentEditor(props: HostProps) {
  return <GraphicalEditorLoader<HostProps> loadEditor={loadEditor} {...props} />;
}
