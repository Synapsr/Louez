"use client";

// Mounts the Graphical editor around a back-office area in development: the
// (auth) and (dashboard) layouts, where `.theme-lagon` and Graphical's colors
// apply, never a storefront. Production builds drop the import below at
// compile time and render the area as it is.
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState, type ComponentType, type ReactNode } from "react";

type HostProps = { children: ReactNode; route: string };

const loadDevelopmentEditor =
  process.env.NODE_ENV === "development" ? () => import("./development-editor") : null;

export function GraphicalEditorRoot({ children }: { children: ReactNode }) {
  return loadDevelopmentEditor ? (
    <DevelopmentEditorRoot>{children}</DevelopmentEditorRoot>
  ) : (
    children
  );
}

function DevelopmentEditorRoot({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const route = search ? `${pathname}?${search}` : pathname;
  const [Editor, setEditor] = useState<ComponentType<HostProps> | null>(null);

  useEffect(() => {
    if (!loadDevelopmentEditor) return;
    let active = true;
    void loadDevelopmentEditor().then(
      ({ default: editor }) => {
        if (active) setEditor(() => editor);
      },
      (error) => {
        if (active) console.error("Graphical shell unavailable; app retained.", error);
      },
    );
    return () => {
      active = false;
    };
  }, []);

  return Editor ? <Editor route={route}>{children}</Editor> : children;
}
