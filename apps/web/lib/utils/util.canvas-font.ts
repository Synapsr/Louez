/** The computed font properties a canvas `font` shorthand may carry. */
export type CanvasFontParts = Pick<
  CSSStyleDeclaration,
  "fontStyle" | "fontWeight" | "fontSize" | "fontFamily"
>;

/**
 * An element's font as a canvas reads it: style, weight, size and family
 * only. The computed `font` shorthand, or a `font-variant` such as
 * `tabular-nums`, is no valid canvas font: Chromium then ignores the
 * assignment and measures with its default 10px sans-serif.
 */
export const canvasFont = ({ fontStyle, fontWeight, fontSize, fontFamily }: CanvasFontParts) =>
  [fontStyle, fontWeight, fontSize || "16px", fontFamily || "sans-serif"]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(" ");
