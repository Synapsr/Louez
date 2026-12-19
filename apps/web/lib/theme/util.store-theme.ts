/**
 * Store theme → CSS variables, computed on the server so the first paint
 * already carries the tenant's primary colour (no platform-blue flash).
 *
 * The text colour on the primary follows WCAG contrast (see
 * `getContrastForeground`); text painted in the store colour goes through
 * its ink (see `getStoreInkColor`).
 */

export type StoreThemeMode = "light" | "dark";

export interface StoreThemeInput {
  mode: StoreThemeMode;
  primaryColor: string;
}

/** Theme of a store that never picked one: light, platform blue. */
export const DEFAULT_STORE_THEME: StoreThemeInput = { mode: "light", primaryColor: "#0066FF" };

/**
 * `theme-color` of the viewport meta per mode. `dark` is the hex form of
 * the `.dark { --background }` token in `globals.css` (oklch(0.145 0 0)),
 * so the browser chrome matches the page behind it.
 */
export const STORE_THEME_VIEWPORT_COLORS: Record<StoreThemeMode, string> = {
  light: "#ffffff",
  dark: "#0a0a0a",
};

export interface StoreThemeVariables {
  "--primary": string;
  "--primary-foreground": string;
  /** The primary as text, links and focus ring: AA on the store's ground. */
  "--primary-ink": string;
  "--ring": string;
}

interface RgbColor {
  r: number;
  g: number;
  b: number;
}

interface OklchColor {
  lightness: number;
  chroma: number;
  hue: number;
}

const HEX_PATTERN = /^#?([\da-f]{3}|[\da-f]{6})$/i;

const DARK_FOREGROUND = "oklch(0.205 0 0)";
const LIGHT_FOREGROUND = "oklch(0.985 0 0)";
/** Relative luminance of `oklch(0.985 0 0)` (~#fafafa) in WCAG 2.1 linear sRGB. */
const LIGHT_FOREGROUND_LUMINANCE = 0.956;
/** Relative luminance of `oklch(0.205 0 0)`: a grey of OKLCH lightness L has L³. */
const DARK_FOREGROUND_LUMINANCE = 0.205 ** 3;
/**
 * Below 3.0:1 against white, light text is unreadable on buttons and dark text
 * achieves >= 5.8:1. At or above 3.0:1 (including mid-tone brand hues such as
 * #548A68 or #e0559b), white text stays preferred and `getStoreThemeVariables`
 * gently deepens `--primary` if needed to reach WCAG AA 4.5:1.
 */
const MIN_LIGHT_FOREGROUND_CONTRAST = 3.0;
const TARGET_WCAG_AA_CONTRAST = 4.5;
const LIGHTNESS_STEP = 0.005;
const MIN_ADJUSTED_LIGHTNESS = 0.1;

/** Parses `#rgb` / `#rrggbb` (hash optional) into 0–255 channels. */
export const parseHexColor = (hexColor: string): RgbColor | null => {
  const match = hexColor.trim().match(HEX_PATTERN);
  const digits = match?.[1];

  if (!digits) {
    return null;
  }

  const expanded =
    digits.length === 3
      ? digits
          .split("")
          .map((digit) => digit + digit)
          .join("")
      : digits;

  return {
    r: Number.parseInt(expanded.slice(0, 2), 16),
    g: Number.parseInt(expanded.slice(2, 4), 16),
    b: Number.parseInt(expanded.slice(4, 6), 16),
  };
};

const srgbToLinear = (channel: number): number =>
  channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

/** WCAG 2.1 relative luminance in `[0, 1]`. */
export const getRelativeLuminance = (rgb: RgbColor): number =>
  0.2126 * srgbToLinear(rgb.r / 255) +
  0.7152 * srgbToLinear(rgb.g / 255) +
  0.0722 * srgbToLinear(rgb.b / 255);

/** WCAG 2.1 contrast ratio between two relative luminances (`1` to `21`). */
export const getContrastRatio = (l1: number, l2: number): number =>
  (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);

const rgbToOklch = (rgb: RgbColor): OklchColor => {
  const lr = srgbToLinear(rgb.r / 255);
  const lg = srgbToLinear(rgb.g / 255);
  const lb = srgbToLinear(rgb.b / 255);

  // Linear sRGB → XYZ (D65)
  const x = 0.4124564 * lr + 0.3575761 * lg + 0.1804375 * lb;
  const y = 0.2126729 * lr + 0.7151522 * lg + 0.072175 * lb;
  const z = 0.0193339 * lr + 0.119192 * lg + 0.9503041 * lb;

  // XYZ → LMS (OKLab M1)
  const l = 0.8189330101 * x + 0.3618667424 * y - 0.1288597137 * z;
  const m = 0.0329845436 * x + 0.9293118715 * y + 0.0361456387 * z;
  const s = 0.0482003018 * x + 0.2643662691 * y + 0.633851707 * z;

  const l_ = Math.cbrt(l);
  const m_ = Math.cbrt(m);
  const s_ = Math.cbrt(s);

  // LMS' → OKLab (M2)
  const lightness = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_;
  const a = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
  const b = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;

  const chroma = Math.sqrt(a * a + b * b);
  const hueRaw = Math.atan2(b, a) * (180 / Math.PI);
  const hue = hueRaw < 0 ? hueRaw + 360 : hueRaw;

  return { lightness, chroma, hue };
};

const oklchToRelativeLuminance = ({ lightness, chroma, hue }: OklchColor): number => {
  const rad = (hue * Math.PI) / 180;
  const a = chroma * Math.cos(rad);
  const b = chroma * Math.sin(rad);

  const l_ = lightness + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = lightness - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = lightness - 0.0894841775 * a - 1.291485548 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  const x = 1.2270138511 * l - 0.5577999807 * m + 0.281256149 * s;
  const y = -0.0405801784 * l + 1.1122568696 * m - 0.0716766787 * s;
  const z = -0.0763812845 * l - 0.4214819784 * m + 1.5861632204 * s;

  const lr = clamp01(3.2404542 * x - 1.5371385 * y - 0.4985314 * z);
  const lg = clamp01(-0.969266 * x + 1.8760108 * y + 0.041556 * z);
  const lb = clamp01(0.0556434 * x - 0.2040259 * y + 1.0572252 * z);

  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
};

const formatOklch = ({ lightness, chroma, hue }: OklchColor): string =>
  `oklch(${lightness.toFixed(3)} ${chroma.toFixed(3)} ${hue.toFixed(1)})`;

/**
 * sRGB hex → `oklch(L C H)` string for Tailwind v4 tokens.
 * Returns `null` for anything that is not a 3- or 6-digit hex colour.
 */
export const hexToOklch = (hexColor: string): string | null => {
  const rgb = parseHexColor(hexColor);

  if (!rgb) {
    return null;
  }

  return formatOklch(rgbToOklch(rgb));
};

/**
 * Text colour that reads on the given background, based on WCAG 2.1 relative
 * luminance: near-white when contrast against white is at least 3.0:1
 * (keeping mid-tone brand hues like #548A68 or #e0559b on crisp white text),
 * near-black on bright backgrounds where white becomes unreadable.
 */
export const getContrastForeground = (hexColor: string): string | null => {
  const light = prefersLightForeground(hexColor);
  return light === null ? null : light ? LIGHT_FOREGROUND : DARK_FOREGROUND;
};

/**
 * Light text on this colour, or dark: light whenever it reaches 3.0:1. The one
 * rule for text on the store colour, shared by the storefront, the online
 * store editor's sketch, the e-mails and the PDFs, so all show the same button.
 * `null` for a colour that isn't a hex.
 */
export const prefersLightForeground = (hexColor: string): boolean | null => {
  const rgb = parseHexColor(hexColor);

  if (!rgb) {
    return null;
  }

  const whiteContrast = getContrastRatio(getRelativeLuminance(rgb), LIGHT_FOREGROUND_LUMINANCE);
  return whiteContrast >= MIN_LIGHT_FOREGROUND_CONTRAST;
};

/**
 * Deepens a mid-tone brand colour's OKLCH lightness just enough for white
 * button text to meet WCAG AA (4.5:1) while preserving its hue and chroma.
 */
const ensureWhiteTextContrast = (oklch: OklchColor): OklchColor => {
  let lightness = oklch.lightness;

  while (
    lightness > MIN_ADJUSTED_LIGHTNESS &&
    getContrastRatio(
      oklchToRelativeLuminance({ ...oklch, lightness }),
      LIGHT_FOREGROUND_LUMINANCE,
    ) < TARGET_WCAG_AA_CONTRAST
  ) {
    lightness = Math.max(MIN_ADJUSTED_LIGHTNESS, lightness - LIGHTNESS_STEP);
  }

  return { ...oklch, lightness };
};

/** Text has to read on a white page (light store) or a dark card (dark store, oklch(0.205 0 0)). */
const INK_GROUND_LUMINANCE: Record<StoreThemeMode, number> = {
  light: 1,
  dark: DARK_FOREGROUND_LUMINANCE,
};
const INK_MIN_CONTRAST = 4.5;

const toHex = ({ r, g, b }: RgbColor): string =>
  `#${[r, g, b].map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;

/**
 * The store colour as an ink (« Total », links, focus ring): the same hue,
 * taken towards black on a light store or towards white on a dark one, just
 * far enough to read at 4.5:1 (WCAG AA). A colour that already reads stays
 * as it is: the default blue on white (4.8:1) does not move. A light green
 * #16a34a (3.2:1 on white) becomes a deeper green. (Audit AA 2026-11-30.)
 */
export const getStoreInkColor = (hexColor: string, mode: StoreThemeMode): string | null => {
  const rgb = parseHexColor(hexColor);

  if (!rgb) {
    return null;
  }

  const ground = INK_GROUND_LUMINANCE[mode];
  const target = mode === "dark" ? 255 : 0;

  for (let step = 0; step <= 50; step++) {
    const t = step / 50;
    const mixed = {
      r: Math.round(rgb.r + (target - rgb.r) * t),
      g: Math.round(rgb.g + (target - rgb.g) * t),
      b: Math.round(rgb.b + (target - rgb.b) * t),
    };

    if (getContrastRatio(getRelativeLuminance(mixed), ground) >= INK_MIN_CONTRAST) {
      return step === 0 ? hexToOklch(hexColor) : hexToOklch(toHex(mixed));
    }
  }

  return mode === "dark" ? LIGHT_FOREGROUND : DARK_FOREGROUND;
};

/**
 * The variables a store overrides. `null` when the stored colour is
 * unusable, so callers fall back to the platform palette instead of
 * emitting `oklch(NaN …)`.
 */
export const getStoreThemeVariables = (theme: StoreThemeInput): StoreThemeVariables | null => {
  const rgb = parseHexColor(theme.primaryColor);
  const primaryForeground = getContrastForeground(theme.primaryColor);
  const primaryInk = getStoreInkColor(theme.primaryColor, theme.mode);

  if (!rgb || !primaryForeground || !primaryInk) {
    return null;
  }

  const rawOklch = rgbToOklch(rgb);
  const primaryOklch =
    primaryForeground === LIGHT_FOREGROUND ? ensureWhiteTextContrast(rawOklch) : rawOklch;
  const primary = formatOklch(primaryOklch);

  return {
    "--primary": primary,
    "--primary-foreground": primaryForeground,
    "--primary-ink": primaryInk,
    // The focus ring has to stand out from the page too (3:1): the ink does.
    "--ring": primaryInk,
  };
};

/**
 * CSS text for an inline `<style>` rendered by the storefront layout.
 *
 * Targets `:root`, `.dark` and `.light` together: the palette blocks in
 * `globals.css` redefine `--primary` under each of those selectors, and the
 * tenant colour has to win in every mode. Render the tag after the global
 * stylesheet (anywhere in `<body>` does), as the tie on specificity is
 * broken by source order. A second rule sends `text-primary` to the ink, so
 * store-coloured text reads at 4.5:1 (only the storefront and the partner
 * space render this tag). Empty string when the colour is invalid.
 */
export const buildStoreThemeStyle = (theme: StoreThemeInput): string => {
  const variables = getStoreThemeVariables(theme);

  if (!variables) {
    return "";
  }

  const declarations = Object.entries(variables)
    .map(([name, value]) => `${name}:${value}`)
    .join(";");

  // Text painted in the store colour reads through its ink (« Total », links). In
  // Tailwind's utilities layer, after its own `.text-primary`: a state variant
  // (`hover:`, `data-[…]:`) still wins, as it would over any utility.
  return `:root,.dark,.light{${declarations}}@layer utilities{.text-primary{color:var(--primary-ink)}}`;
};

/** Class the theme root carries; `.dark` flips every token in `globals.css`. */
export const getStoreThemeClassName = (mode: StoreThemeMode): "dark" | undefined =>
  mode === "dark" ? "dark" : undefined;
