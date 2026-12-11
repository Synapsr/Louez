"use client";

// The Graphical editor's adapter, loaded only in development
// (editor-root.tsx → development-editor.tsx). Keep the theme registry in sync
// with project.json when a theme is added.
import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import {
  GraphicalInstalledEditor,
  isGraphicalInteraction,
  readGraphicalProject,
} from "@graphical/editor/native";
import "@graphical/editor/styles.css";

import { readColorMode, subscribeColorMode } from "./color-mode-bridge";
import { registerEditorInteraction } from "./interaction-boundary";
import project from "./project.json";
import roleMap from "./role-map.json";
import theme from "./themes/graphical.json";

const current = readGraphicalProject(project, { "themes/graphical.json": theme }, roleMap);

const noColorMode = () => undefined;

export default function InstalledEditor({
  children,
  route,
}: {
  children: ReactNode;
  route: string;
}) {
  useEffect(() => registerEditorInteraction(isGraphicalInteraction), []);

  // Where next-themes owns the mode (the dashboard), the editor's mode switch
  // goes through it; elsewhere (the sign-in pages) the editor follows and sets
  // the role map's `.dark` class on <html> itself.
  const colorModeSource = useSyncExternalStore(subscribeColorMode, readColorMode, noColorMode);
  const colorMode = colorModeSource
    ? { colorMode: colorModeSource.mode, onColorModeChange: colorModeSource.setMode }
    : {};

  return (
    <GraphicalInstalledEditor
      document={current.document}
      roleMap={current.roleMap}
      handoffContext={current.handoffContext}
      route={route}
      initialPanelOpen
      {...colorMode}
    >
      {children}
    </GraphicalInstalledEditor>
  );
}
