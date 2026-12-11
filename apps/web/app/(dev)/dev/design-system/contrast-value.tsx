"use client";

import { useLayoutEffect, useRef, useState } from "react";

import { cn } from "@louez/utils";

import { useThemeRevision } from "./use-theme-revision";
import { measureContrast } from "./util.contrast";

interface ContrastValueProps {
  label: string;
  /** A CSS colour, usually a `var()`: resolved where this element sits. */
  color: string;
  /** What it lies on, bottom first (a card, then a translucent wash). */
  ground: readonly string[];
  /** 4.5 for words, 3 for a dot or an edge (WCAG 1.4.3 and 1.4.11). */
  minimum: number;
  /** Re-measures when it changes (a palette, a mode). */
  watch?: string;
}

/**
 * A live WCAG ratio: hidden probes take the colours where the readout sits (so a column's
 * inline palette applies), then a canvas composites them as the screen does.
 */
export const ContrastValue = ({ label, color, ground, minimum, watch }: ContrastValueProps) => {
  const probesRef = useRef<HTMLSpanElement>(null);
  const revision = useThemeRevision();
  const [ratio, setRatio] = useState<number | null>(null);
  const groundKey = ground.join("|");

  useLayoutEffect(() => {
    const probes = probesRef.current?.children;
    if (!probes) return;
    const resolved = Array.from(probes, (probe) => getComputedStyle(probe).color);
    const [top, ...below] = resolved;
    if (!top) return;
    // Syncing with the DOM: the colours only exist once the styles apply.
    setRatio(measureContrast(top, below));
  }, [revision, watch, color, groundKey]);

  const fails = ratio !== null && ratio < minimum;

  return (
    <span className={cn("whitespace-nowrap", fails && "text-destructive")}>
      {label} {ratio === null ? "…" : `${ratio.toFixed(1)}:1`}
      {fails && " ✕"}
      <span ref={probesRef} hidden>
        <span style={{ color }} />
        {/* Bottom first: the order is the paint order. */}
        {ground.map((layer, index) => (
          <span key={`${index}:${layer}`} style={{ color: layer }} />
        ))}
      </span>
    </span>
  );
};
