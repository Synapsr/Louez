import { DEFAULT_STORE_THEME, hexToOklch, parseHexColor } from "@/lib/theme/util.store-theme";

/**
 * Pure white and black: the only pair that reads at 4.5:1 or more on every
 * colour (4.58:1 at worst, on a mid tone); the storefront's softer inks
 * (0.985 and 0.205) drop to 4.2:1 there.
 */
const DARK_INK = "oklch(0 0 0)";
const LIGHT_INK = "oklch(1 0 0)";
const DARK_INK_LUMINANCE = 0;
const LIGHT_INK_LUMINANCE = 1;

const srgbToLinear = (channel: number): number => {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
};

/** WCAG relative luminance of a hex colour; `null` when it is not one. */
export const relativeLuminance = (hexColor: string): number | null => {
  const rgb = parseHexColor(hexColor);
  if (!rgb) return null;
  return 0.2126 * srgbToLinear(rgb.r) + 0.7152 * srgbToLinear(rgb.g) + 0.0722 * srgbToLinear(rgb.b);
};

const contrastRatio = (a: number, b: number): number =>
  (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/**
 * The ink that reads best on a store's colour, by WCAG contrast: white or
 * black, whichever stands further from it.
 * The storefront itself flips on a luma threshold that keeps white on medium
 * tones; a picture this small needs the stronger of the two instead.
 */
export const readableInkOn = (hexColor: string): { ink: string; ratio: number } | null => {
  const luminance = relativeLuminance(hexColor);
  if (luminance === null) return null;
  const onLight = contrastRatio(luminance, LIGHT_INK_LUMINANCE);
  const onDark = contrastRatio(luminance, DARK_INK_LUMINANCE);
  return onLight >= onDark ? { ink: LIGHT_INK, ratio: onLight } : { ink: DARK_INK, ratio: onDark };
};

export type StoreColorVariables = Record<"--primary" | "--primary-foreground" | "--ring", string>;

/**
 * The variables the advisor's miniature sets on itself to wear the store's
 * colour, as the storefront does on its root. A colour that does not parse
 * falls back to the theme of a store that never picked one.
 */
export const storeColorVariables = (primaryColor: string): StoreColorVariables => {
  const color = parseHexColor(primaryColor) ? primaryColor : DEFAULT_STORE_THEME.primaryColor;
  const primary = hexToOklch(color) ?? "";
  return {
    "--primary": primary,
    "--primary-foreground": readableInkOn(color)?.ink ?? LIGHT_INK,
    "--ring": primary,
  };
};

/** The first letter of the store's name, for the miniature's avatar. */
export const storeInitial = (storeName: string): string =>
  Array.from(storeName.trim())[0]?.toLocaleUpperCase() ?? "";
