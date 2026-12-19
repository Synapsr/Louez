"use client";

import { useLayoutEffect, useRef, useState } from "react";

import { useThemeRevision } from "./use-theme-revision";

/**
 * Reads a value from an element's computed style, and reads it again each
 * time the theme changes (the editor, the color mode). `read` must be stable:
 * a module-level function or a `useCallback`.
 */
export const useComputedStyle = <Element extends HTMLElement>(
  read: (style: CSSStyleDeclaration) => string,
) => {
  const ref = useRef<Element>(null);
  const revision = useThemeRevision();
  const [value, setValue] = useState<string | null>(null);

  useLayoutEffect(() => {
    if (!ref.current) return;
    // Syncing with the DOM: the value only exists once the styles apply.
    setValue(read(getComputedStyle(ref.current)));
  }, [read, revision]);

  return [ref, value] as const;
};
