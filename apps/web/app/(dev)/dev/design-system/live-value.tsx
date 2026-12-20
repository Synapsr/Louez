"use client";

import type { ReactNode } from "react";

import { cn } from "@louez/utils";

import { useComputedStyle } from "./use-computed-style";
import { STYLE_READERS, type StyleMeasure } from "./util.style-readers";

interface LiveValueProps {
  /** Classes of the measured element (the specimen itself). */
  className?: string;
  /** What to read from the measured element's computed style. */
  measure: StyleMeasure;
  label: string;
  note?: string;
  children?: ReactNode;
}

/**
 * A specimen and what the browser resolved for it, re-read when the theme
 * changes: the element carrying `className` is the one measured.
 */
export const LiveValue = ({ className, measure, label, note, children }: LiveValueProps) => {
  const [ref, value] = useComputedStyle<HTMLDivElement>(STYLE_READERS[measure]);

  return (
    <div className="flex min-w-0 flex-col gap-s">
      <div ref={ref} className={cn("min-w-0", className)}>
        {children}
      </div>
      <div className="min-w-0">
        <p className="truncate font-data text-body-s">{label}</p>
        <p className="text-muted-foreground font-data text-body-xs break-words">
          {value ?? "…"}
          {note && ` · ${note}`}
        </p>
      </div>
    </div>
  );
};
