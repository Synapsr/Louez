"use client";

import type { ReactNode } from "react";

import { useComputedStyle } from "./use-computed-style";
import { STYLE_READERS } from "./util.style-readers";

interface HeadingSampleProps {
  level: 1 | 2 | 3;
  /** The classes the heading carries in the app. */
  className: string;
  children: ReactNode;
}

/**
 * A real heading element, measured itself: `.theme-lagon :is(h1, h2, h3)`
 * targets the tag, so a wrapper would not show its rule.
 */
export const HeadingSample = ({ level, className, children }: HeadingSampleProps) => {
  const [ref, value] = useComputedStyle<HTMLHeadingElement>(STYLE_READERS.text);

  return (
    <div className="min-w-0 space-y-s">
      {level === 1 && (
        <h1 ref={ref} className={className}>
          {children}
        </h1>
      )}
      {level === 2 && (
        <h2 ref={ref} className={className}>
          {children}
        </h2>
      )}
      {level === 3 && (
        <h3 ref={ref} className={className}>
          {children}
        </h3>
      )}
      <div className="min-w-0">
        <p className="truncate font-data text-body-s">
          h{level} · {className}
        </p>
        <p className="text-muted-foreground font-data text-body-xs break-words">{value ?? "…"}</p>
      </div>
    </div>
  );
};
