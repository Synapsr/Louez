/**
 * Colours of the native chrome, from the dashboard's V3 palette
 * (packages/ui theme tokens): light and dark, picked from the page's theme.
 * Pure (no React Native import) so it runs under `node --test`.
 */

export type ColorScheme = "light" | "dark";

export interface Palette {
  scheme: ColorScheme;
  /** Page ground (`--background`) until the page reports its own. */
  background: string;
  /** Cards, the island, the sheet's rows (`--card`). */
  surface: string;
  /** The stone pill behind the active tab, the sheet's ground (`--muted`). */
  muted: string;
  /** The active tab's pill over Liquid Glass: the sidebar's current page, translucent (`--sidebar-current`). */
  glassPill: string;
  /** Hairline edge of what floats (the island). */
  hairline: string;
  /** Edge of a white pill at rest, the Create sheet's rows (`--hairline`). */
  pillHairline: string;
  /** Dividers and the sheet's handle (`--border`). */
  border: string;
  text: string;
  /** Icons and labels at rest (`--muted-foreground`). */
  textMuted: string;
  /**
   * What is chosen: the active tab, the spinner, the in-app browser's
   * controls (`--primary-ink`: ink in V3, light at night).
   */
  accent: string;
  /** The main action's ink disc and its icon. */
  ink: string;
  onInk: string;
  /** Notification count: Outremer, the colour V3 keeps for notifications (`--info`). */
  badge: string;
  onBadge: string;
  shadowOpacity: number;
}

export const PALETTES: Readonly<Record<ColorScheme, Palette>> = {
  light: {
    scheme: "light",
    background: "#ffffff",
    surface: "#ffffff",
    muted: "#f3f1ed",
    glassPill: "rgba(0, 0, 0, 0.075)",
    hairline: "rgba(0, 0, 0, 0.32)",
    pillHairline: "rgba(0, 0, 0, 0.14)",
    border: "rgba(136, 134, 130, 0.26)",
    text: "#100e0b",
    textMuted: "#6e6b68",
    accent: "#100e0b",
    ink: "#100e0b",
    onInk: "#ffffff",
    badge: "#4435f8",
    onBadge: "#ffffff",
    shadowOpacity: 0.08,
  },
  dark: {
    scheme: "dark",
    background: "#161513",
    surface: "#1b1a18",
    muted: "#24221f",
    glassPill: "rgba(255, 255, 255, 0.1)",
    hairline: "rgba(255, 255, 255, 0.32)",
    pillHairline: "rgba(255, 255, 255, 0.16)",
    border: "rgba(110, 107, 104, 0.26)",
    text: "#f3f1ed",
    textMuted: "#a8a49e",
    accent: "#f3f1ed",
    ink: "#f3f1ed",
    onInk: "#161513",
    badge: "#5d6aff",
    onBadge: "#ffffff",
    shadowOpacity: 0.5,
  },
};

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const RGB =
  /^rgba?\(\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*(?:[,/]\s*(0|1|0?\.\d+|\d{1,3}%)\s*)?\)$/i;

/**
 * The page's background (`page.background`) as a colour React Native draws
 * the same way: hex or rgb() only (no oklch, no names), opaque. Null for
 * anything else: the palette's ground is used then.
 */
export function readPageBackground(value: string | null | undefined): string | null {
  if (!value) return null;
  const color = value.trim();
  if (HEX.test(color)) {
    // Translucent hex (#rgba, #rrggbbaa): the alpha is dropped.
    if (color.length === 5) return color.slice(0, 4).toLowerCase();
    if (color.length === 9) return color.slice(0, 7).toLowerCase();
    return color.toLowerCase();
  }
  const match = RGB.exec(color);
  if (!match) return null;
  const channels = [match[1], match[2], match[3]].map(Number);
  if (channels.some((channel) => !(channel >= 0 && channel <= 255))) return null;
  return `rgb(${channels.join(", ")})`;
}
