"use client";

import { useCallback } from "react";

import { useComputedStyle } from "./use-computed-style";

interface TokenSwatchProps {
  /** A CSS custom property, `--background`. */
  token: string;
}

// The chip paints the token: its computed background is the color resolved
// (a `color-mix()` or a `var()` chain becomes one color).
const readPaintedColor = (style: CSSStyleDeclaration) => style.backgroundColor;

/**
 * A color token: its chip on a checkerboard (for translucent levels), its
 * name and the color the browser resolved, the declaration in the tooltip.
 */
export const TokenSwatch = ({ token }: TokenSwatchProps) => {
  const readDeclaration = useCallback(
    (style: CSSStyleDeclaration) => style.getPropertyValue(token).trim(),
    [token],
  );
  const [ref, declaration] = useComputedStyle<HTMLDivElement>(readDeclaration);
  const [chipRef, painted] = useComputedStyle<HTMLSpanElement>(readPaintedColor);
  const value = declaration ? painted : declaration;

  return (
    <div ref={ref} className="flex min-w-0 items-center gap-m" title={declaration ?? undefined}>
      <span className="relative size-10 shrink-0 overflow-hidden corner-m bg-[repeating-conic-gradient(var(--muted)_0_25%,var(--background)_0_50%)] bg-size-[10px_10px]">
        {/* The token is data: its name is only known at runtime. */}
        <span
          ref={chipRef}
          className="absolute inset-0 corner-m shadow-[inset_0_0_0_var(--border-s)_var(--border)]"
          style={{ background: `var(${token})` }}
        />
      </span>
      <span className="min-w-0">
        <span className="block truncate font-data text-body-s">{token}</span>
        <span className="text-muted-foreground block truncate font-data text-body-xs">
          {value === null ? "…" : value || "non défini"}
        </span>
      </span>
    </div>
  );
};
