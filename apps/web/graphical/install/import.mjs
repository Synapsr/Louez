// Writes graphical/install/import.json, the Graphical install's input, for
// Louez's back office (the `.theme-lagon` art direction, docs/design/DA.md).
// Run from the monorepo root: node apps/web/graphical/install/import.mjs
import { writeFile } from "node:fs/promises";
import { extendRoleMap, shadcnProfile } from "@graphical/editor/install";

const GLOBALS = "packages/ui/src/styles/globals.css";
const lagon = (variable, token, extra = {}) => ({
  variable,
  token,
  defined: { path: GLOBALS, selector: ".theme-lagon" },
  ...extra,
});

// Tailwind's own theme variables that Louez neither defines nor overrides:
// the analysis reads Tailwind's defaults itself.
const tailwindDefaults = [
  "--spacing",
  "--font-serif",
  ...[
    "xs",
    "sm",
    "base",
    "lg",
    "xl",
    "2xl",
    "3xl",
    "4xl",
    "5xl",
    "6xl",
    "7xl",
    "8xl",
    "9xl",
  ].flatMap((step) => [`--text-${step}`, `--text-${step}--line-height`]),
  "--font-weight-normal",
  "--font-weight-medium",
  "--font-weight-semibold",
  "--tracking-tighter",
  "--tracking-tight",
  "--tracking-normal",
  "--tracking-wide",
  "--tracking-wider",
];

// Colors that keep their authored value. Chart paint is data. The others are
// `.theme-lagon` tokens no Graphical color carries in both modes:
// --notification-foreground and --sidebar-primary-foreground are white in both
// modes (the blue count badges), --photo-ground stays a light ground for
// product photos at night (#ece9e5), and --action-hover brightens the dark
// mode's light action to white, where neutral-9 would dim it.
const keptColors = [
  "--chart-1",
  "--chart-2",
  "--chart-3",
  "--chart-4",
  "--chart-5",
  "--notification-foreground",
  "--sidebar-primary-foreground",
  "--photo-ground",
  "--action-hover",
];

const roleMap = extendRoleMap(shadcnProfile(), {
  remove: [...tailwindDefaults, ...keptColors],
  tokens: [
    lagon("--background", "neutral-1"),
    lagon("--foreground", "neutral-10"),
    lagon("--card", { light: "neutral-1", dark: "neutral-2" }),
    lagon("--card-foreground", "neutral-10"),
    lagon("--popover", { light: "neutral-1", dark: "neutral-2" }),
    lagon("--popover-foreground", "neutral-10"),
    lagon("--primary", "primary"),
    lagon("--primary-ink", "primary"),
    lagon("--primary-foreground", "primary.foreground"),
    lagon("--action", "primary"),
    lagon("--action-foreground", "primary.foreground"),
    lagon("--secondary", "neutral-3"),
    lagon("--secondary-foreground", "neutral-10"),
    lagon("--muted", "neutral-3"),
    lagon("--muted-foreground", "neutral-8"),
    lagon("--accent", "neutral-3"),
    lagon("--accent-foreground", "neutral-10"),
    lagon("--well", "neutral-3"),
    lagon("--well-hover", "neutral-4"),
    lagon("--border", { light: "neutral-4", dark: "neutral-10-transparent" }),
    lagon("--input", { light: "neutral-5", dark: "neutral-10-transparent" }),
    lagon("--ring", "neutral-10"),
    lagon("--destructive", "error"),
    lagon("--destructive-foreground", "on:error"),
    lagon("--notification", "color-1"),
    lagon("--info", "color-1"),
    lagon("--sidebar", { light: "neutral-3", dark: "neutral-1" }),
    lagon("--sidebar-foreground", "neutral-10"),
    lagon("--sidebar-primary", "neutral-9"),
    lagon("--sidebar-accent", "neutral-10-transparent"),
    lagon("--sidebar-accent-foreground", "neutral-10"),
    lagon("--sidebar-border", { light: "neutral-5", dark: "neutral-10-transparent" }),
    lagon("--sidebar-ring", "neutral-10"),
    lagon("--radius", "radius.s", { format: "rem" }),
    {
      variable: "--font-sans",
      token: "font.body",
      defined: { path: GLOBALS, selector: "@theme inline" },
    },
    {
      variable: "--font-mono",
      token: "font.data",
      defined: { path: GLOBALS, selector: "@theme inline" },
    },
  ],
  appearance: {
    initial: { navigation: "subtle", grouping: "cards", surface: "outlined" },
  },
});

// Graphical's colors apply to the back office only, the `.theme-lagon` subtree
// (LagonThemeRoot puts it on <html>). Storefronts keep their authored `:root`
// and `.dark` colors and each store's own primary; structure (type, spacing,
// corners, strokes) is shared by both.
roleMap.colorScope = ".theme-lagon";

// Data, artwork and semantic status families keep their authored values:
// charts and season markers paint data, the reservation/badge hues are the
// state colours DA.md fixes, reeent is a partner brand.
roleMap.fixed = [
  ...keptColors,
  "--season-1",
  "--season-2",
  "--season-3",
  "--season-4",
  "--reeent",
  "--reeent-ink",
  "--reeent-ink-foreground",
];

// Louez's back-office values (`.theme-lagon` and its dark block).
const document = {
  name: "Louez",
  theme: {
    primaryActionColor: "neutral-10",
    // Neutral 10's transparent level at the ink tints `.theme-lagon` authors:
    // the sidebar's 4.5% hover in light, the 8% hairline border in dark.
    colorTranslucency: { light: { "neutral-10": 5 }, dark: { "neutral-10": 8 } },
    colors: {
      light: {
        "color-1": "#4435f8",
        "neutral-1": "#ffffff",
        "neutral-2": "#f9f8f6",
        "neutral-3": "#f3f1ed",
        "neutral-4": "#ece9e5",
        "neutral-5": "#e4e1dd",
        "neutral-6": "#adaaa7",
        "neutral-7": "#888682",
        "neutral-8": "#6e6b68",
        "neutral-9": "#373532",
        "neutral-10": "#100e0b",
        success: "#009966",
        warning: "#f0b100",
        error: "#e40014",
      },
      dark: {
        "color-1": "#5d6aff",
        "neutral-1": "#161513",
        "neutral-2": "#1b1a18",
        "neutral-3": "#24221f",
        "neutral-4": "#2b2926",
        "neutral-5": "#3a3734",
        "neutral-6": "#54524f",
        "neutral-7": "#6e6b68",
        "neutral-8": "#a8a49e",
        "neutral-9": "#d3d0cd",
        "neutral-10": "#f3f1ed",
        success: "#00bc7d",
        warning: "#fcbb00",
        error: "#ff6467",
      },
    },
    // DA.md's weights: body 420, titles and labels 500, `font-semibold` 560,
    // in Inter's variable range. Install refits body weights to the source's
    // use (Regular anchors on an html/body weight, and `.theme-lagon` sets 420
    // on the theme root instead, so it lands on 400 and Tailwind's 600), so
    // after an install put body back at 420/500/560 in themes/graphical.json,
    // with its adjustmentBaseline, and run `graphical-install --theme graphical`.
    fonts: {
      body: {
        family: '"Inter Variable", "Inter Variable Fallback", sans-serif',
        weights: { regular: 420, medium: 500, heavy: 560 },
      },
      display: {
        family: '"Inter Variable", "Inter Variable Fallback", sans-serif',
        weights: { regular: 420, medium: 500, heavy: 560 },
      },
      data: {
        family: 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace',
        weights: { regular: 420, medium: 500, heavy: 560 },
      },
    },
  },
};

// The authored value of each mapped variable, as `.theme-lagon` writes it.
const source = {
  light: {
    "--background": "#ffffff",
    "--foreground": "#100e0b",
    "--card": "#ffffff",
    "--card-foreground": "#100e0b",
    "--popover": "#ffffff",
    "--popover-foreground": "#100e0b",
    "--primary": "#100e0b",
    "--primary-ink": "#100e0b",
    "--primary-foreground": "#ffffff",
    "--action": "#100e0b",
    "--action-foreground": "#ffffff",
    "--secondary": "#f3f1ed",
    "--secondary-foreground": "#100e0b",
    "--muted": "#f3f1ed",
    "--muted-foreground": "#6e6b68",
    "--accent": "#f3f1ed",
    "--accent-foreground": "#100e0b",
    "--well": "#f3f1ed",
    "--well-hover": "#ece9e5",
    "--border": "#ece9e5",
    "--input": "#e4e1dd",
    "--ring": "#100e0b",
    "--destructive": "oklch(0.53 0.245 27.325)",
    "--destructive-foreground": "oklch(0.985 0 0)",
    "--notification": "#4435f8",
    "--info": "#4435f8",
    "--sidebar": "#f3f1ed",
    "--sidebar-foreground": "#100e0b",
    "--sidebar-primary": "#373532",
    "--sidebar-accent": "oklch(0 0 0 / 4.5%)",
    "--sidebar-accent-foreground": "#100e0b",
    "--sidebar-border": "#e4e1dd",
    "--sidebar-ring": "#100e0b",
    "--radius": "0.5rem",
  },
  dark: {
    "--background": "#161513",
    "--foreground": "#f3f1ed",
    "--card": "#1b1a18",
    "--card-foreground": "#f3f1ed",
    "--popover": "#201f1c",
    "--popover-foreground": "#f3f1ed",
    "--primary": "#f3f1ed",
    "--primary-ink": "#f3f1ed",
    "--primary-foreground": "#100e0b",
    "--action": "#f3f1ed",
    "--action-foreground": "#100e0b",
    "--secondary": "#24221f",
    "--secondary-foreground": "#f3f1ed",
    "--muted": "#24221f",
    "--muted-foreground": "#a8a49e",
    "--accent": "oklch(1 0 0 / 6%)",
    "--accent-foreground": "#f3f1ed",
    "--well": "#24221f",
    "--well-hover": "#2b2926",
    "--border": "oklch(1 0 0 / 8%)",
    "--input": "oklch(1 0 0 / 13%)",
    "--ring": "#f3f1ed",
    "--destructive": "oklch(0.704 0.191 22.216)",
    "--destructive-foreground": "oklch(0.985 0 0)",
    "--notification": "#5d6aff",
    "--info": "#8598ff",
    "--sidebar": "#0f0e0d",
    "--sidebar-foreground": "#f3f1ed",
    "--sidebar-primary": "#d3d0cd",
    "--sidebar-accent": "oklch(1 0 0 / 6%)",
    "--sidebar-accent-foreground": "#f3f1ed",
    "--sidebar-border": "oklch(1 0 0 / 9%)",
    "--sidebar-ring": "#f3f1ed",
    "--radius": "0.5rem",
  },
};

await writeFile(
  new URL("./import.json", import.meta.url),
  `${JSON.stringify({ document, roleMap, source }, null, 2)}\n`,
);
