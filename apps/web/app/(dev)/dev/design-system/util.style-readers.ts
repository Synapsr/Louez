// Readers for useComputedStyle, by name: a server section picks one with a
// string, and each reader is module-level, so a theme change is the only
// thing that triggers a new read.

const readTracking = (style: CSSStyleDeclaration) =>
  style.letterSpacing === "normal" ? "0" : style.letterSpacing;

/** Tailwind composes every shadow with empty ring and inset layers: keep the theme's own. */
const readShadow = (style: CSSStyleDeclaration) => {
  const layers = style.boxShadow.split(/,(?![^(]*\))/).map((layer) => layer.trim());
  const visible = layers.filter((layer) => !/^rgba\(0, 0, 0, 0\) 0px 0px( 0px)*$/.test(layer));
  return visible.join(", ") || "none";
};

export const STYLE_READERS = {
  /** "14px / 21px · 0px · 420": a text style as the browser resolved it. */
  text: (style: CSSStyleDeclaration) =>
    `${style.fontSize} / ${style.lineHeight} · ${readTracking(style)} · ${style.fontWeight}`,
  weight: (style: CSSStyleDeclaration) => style.fontWeight,
  color: (style: CSSStyleDeclaration) => style.color,
  background: (style: CSSStyleDeclaration) => style.backgroundColor,
  tracking: readTracking,
  width: (style: CSSStyleDeclaration) => style.width,
  radius: (style: CSSStyleDeclaration) => style.borderTopLeftRadius,
  borderWidth: (style: CSSStyleDeclaration) => style.borderTopWidth,
  /** Top-left, top-right, bottom-right, bottom-left, as `border-radius` lists them. */
  corners: (style: CSSStyleDeclaration) =>
    [
      style.borderTopLeftRadius,
      style.borderTopRightRadius,
      style.borderBottomRightRadius,
      style.borderBottomLeftRadius,
    ].join(" "),
  /** Top, right, bottom, left, as `border-width` lists them. */
  edges: (style: CSSStyleDeclaration) =>
    [
      style.borderTopWidth,
      style.borderRightWidth,
      style.borderBottomWidth,
      style.borderLeftWidth,
    ].join(" "),
  boxShadow: readShadow,
  /** "0.15s · cubic-bezier(…)": the transition an element runs. */
  transition: (style: CSSStyleDeclaration) =>
    `${style.transitionDuration} · ${style.transitionTimingFunction}`,
  /** "lagon-enter · 0.32s · cubic-bezier(…)": the animation an element runs. */
  animation: (style: CSSStyleDeclaration) =>
    `${style.animationName} · ${style.animationDuration} · ${style.animationTimingFunction}`,
  /** The first family of the stack, then the size it is set at. */
  family: (style: CSSStyleDeclaration) =>
    `${style.fontFamily.split(",")[0]?.trim() ?? ""} · ${style.fontSize} · ${style.fontWeight}`,
} as const;

export type StyleMeasure = keyof typeof STYLE_READERS;
