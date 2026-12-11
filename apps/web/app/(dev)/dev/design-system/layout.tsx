import { Suspense } from "react";

import { GraphicalEditorRoot } from "@/graphical/editor-root";

import { DesignSystemLayoutContent } from "./design-system-layout-content";

// The messages and the theme are read per request, like the back office's layouts.
export const instant = false;

const DesignSystemLayout = ({ children }: { children: React.ReactNode }) => {
  return (
    <Suspense fallback={null}>
      {/* The Graphical editor, in development only (graphical/editor-root.tsx);
          the content's ThemeProvider hands it the color mode. */}
      <GraphicalEditorRoot>
        <DesignSystemLayoutContent>{children}</DesignSystemLayoutContent>
      </GraphicalEditorRoot>
    </Suspense>
  );
};

export default DesignSystemLayout;
