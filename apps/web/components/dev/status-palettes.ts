import type { Ciel } from "@/lib/matieres/ciels";

/**
 * Reservation status palettes to compare before one is chosen (development only).
 *
 * `actuel` is today's set, copied from packages/ui/src/styles/globals.css so the design-system
 * page can show it beside the proposals whatever palette the switcher has on. The three
 * proposals each give the eight statuses a fill (a block, a list edge, a planning dot), a soft
 * wash, its words, and the badge dots, for the storefront and the back office, by day and by
 * night, plus the Matière Ciel of each status cover.
 *
 * Shared by the switcher (components/dev/status-palette-switcher.tsx), the dev stylesheet
 * (status-palettes.css, written from this file by status-palettes.generate.mjs) and the
 * design-system page (#statuts-palettes). Edit the values here, then regenerate the stylesheet.
 */

export const RESERVATION_STATUS_KEYS = [
  "pending",
  "quote",
  "confirmed",
  "ongoing",
  "completed",
  "cancelled",
  "rejected",
  "declined",
] as const;

export type ReservationStatusKey = (typeof RESERVATION_STATUS_KEYS)[number];

/** The badge dots the back office reads (`[data-badge][data-status]` in globals.css). */
export const STATUS_DOT_KEYS = [
  "pending",
  "quote",
  "confirmed",
  "ongoing",
  "done",
  "cancelled",
] as const;

export type StatusDotKey = (typeof STATUS_DOT_KEYS)[number];

export type StatusTokens = { fill: string; soft: string; text: string };

export type StatusScheme = {
  statuses: Record<ReservationStatusKey, StatusTokens>;
  /** Absent where the scope declares no dot (today's storefront). */
  dots?: Record<StatusDotKey, string>;
};

export type StatusPaletteId = "actuel" | "ciels" | "graphical" | "contraste";

export type StatusPalette = {
  id: StatusPaletteId;
  label: string;
  idea: string;
  /** The Matière Ciel each status card opens on (StatusCover). */
  covers: Record<ReservationStatusKey, Ciel>;
  storefront: { light: StatusScheme; dark: StatusScheme };
  backOffice: { light: StatusScheme; dark: StatusScheme };
};

/** `?statuts=<id>` on any page; `?statuts=actuel` clears the choice. */
export const STATUS_PALETTE_QUERY = "statuts";
export const STATUS_PALETTE_STORAGE_KEY = "louez.dev.statuts";
/** Set on <html> by the switcher; status-palettes.css keys off it. */
export const STATUS_PALETTE_ATTRIBUTE = "data-statuts";

// --- Literal palettes -------------------------------------------------------------------------

type HueSpec = {
  /** OKLCH hue and chroma of the status. */
  h: number;
  c: number;
  /** Light-mode lightness of the fill, the dot, the soft wash and the words. */
  fill?: number;
  dot?: number;
  soft?: number;
  /** The soft wash's chroma, as a share of `c`. */
  softChroma?: number;
  text?: number;
};

const round = (value: number) => Math.round(value * 1000) / 1000;

const DOT_STATUS: Record<StatusDotKey, ReservationStatusKey> = {
  pending: "pending",
  quote: "quote",
  confirmed: "confirmed",
  ongoing: "ongoing",
  done: "completed",
  cancelled: "cancelled",
};

/**
 * One hue per status, the same recipe in every scope: a fill at L 0.6 by day, a soft wash at
 * L 0.96, words at L 0.46 (chroma capped at 0.16 so they stay ink); by night the fill and dot lift
 * around L 0.72-0.74, keeping part of their day-time spread so statuses still part by value, the
 * wash is a deep 65% veil and the words L 0.85.
 */
const literalPalette = (spec: Record<ReservationStatusKey, HueSpec>) => {
  const light: StatusScheme = {
    statuses: {} as StatusScheme["statuses"],
    dots: {} as Record<StatusDotKey, string>,
  };
  const dark: StatusScheme = {
    statuses: {} as StatusScheme["statuses"],
    dots: {} as Record<StatusDotKey, string>,
  };
  for (const status of RESERVATION_STATUS_KEYS) {
    const { h, c, fill = 0.6, soft = 0.96, softChroma = 0.2, text = 0.46 } = spec[status];
    light.statuses[status] = {
      fill: `oklch(${fill} ${round(c)} ${h})`,
      soft: `oklch(${soft} ${round(c * softChroma)} ${h})`,
      text: `oklch(${text} ${round(Math.min(c, 0.16))} ${h})`,
    };
    dark.statuses[status] = {
      fill: `oklch(${round(0.72 + (fill - 0.6) * 0.6)} ${round(c * 0.9)} ${h})`,
      soft: `oklch(0.33 ${round(c * 0.45)} ${h} / 65%)`,
      text: `oklch(0.85 ${round(c * 0.55)} ${h})`,
    };
  }
  for (const dot of STATUS_DOT_KEYS) {
    const { h, c, dot: lightness = 0.6 } = spec[DOT_STATUS[dot]];
    light.dots![dot] = `oklch(${lightness} ${round(c)} ${h})`;
    dark.dots![dot] = `oklch(${round(0.74 + (lightness - 0.6) * 0.8)} ${round(c * 0.9)} ${h})`;
  }
  return { light, dark };
};

// Hues read off each Ciel's first colour (lib/matieres/ciels.ts): Ambre 70, Violet 284 (pushed
// to 296 so it parts from Bleu), Jade 177, Bleu 258 (250), Ardoise 249, Grenat 12, Terre cuite
// 42, Prune 336.
const CIELS_PALETTE = literalPalette({
  pending: { h: 70, c: 0.13, fill: 0.66, dot: 0.62 },
  quote: { h: 296, c: 0.17, fill: 0.56, dot: 0.52 },
  confirmed: { h: 177, c: 0.1 },
  ongoing: { h: 250, c: 0.15, fill: 0.62 },
  completed: { h: 249, c: 0.035 },
  cancelled: { h: 12, c: 0.14 },
  rejected: { h: 42, c: 0.13 },
  declined: { h: 336, c: 0.12 },
});

// Okabe-Ito hues (orange, reddish purple, bluish green, blue, vermillion), each at its own
// lightness so the statuses part by value as well as by hue: the set stays apart under
// protanopia and deuteranopia. Stronger washes than the other sets, for a planning read at a
// glance.
const CONTRASTE_PALETTE = literalPalette({
  pending: { h: 68, c: 0.16, fill: 0.675, dot: 0.64, soft: 0.9, softChroma: 0.5, text: 0.42 },
  quote: { h: 345, c: 0.15, fill: 0.6, dot: 0.52, soft: 0.9, softChroma: 0.45, text: 0.42 },
  confirmed: { h: 168, c: 0.13, dot: 0.58, soft: 0.9, softChroma: 0.45, text: 0.4 },
  ongoing: { h: 245, c: 0.14, fill: 0.5, dot: 0.5, soft: 0.88, softChroma: 0.45, text: 0.36 },
  completed: { h: 90, c: 0, fill: 0.66, dot: 0.48, soft: 0.955, text: 0.44 },
  cancelled: { h: 35, c: 0.17, fill: 0.56, dot: 0.53, soft: 0.91, softChroma: 0.4, text: 0.42 },
  rejected: { h: 35, c: 0.17, fill: 0.56, dot: 0.53, soft: 0.91, softChroma: 0.4, text: 0.42 },
  declined: { h: 345, c: 0.03, fill: 0.64, soft: 0.94, text: 0.42 },
});

// --- Graphical-driven palette -----------------------------------------------------------------

const mix = (color: string, percent: number, other: string) =>
  `color-mix(in oklab, ${color} ${percent}%, ${other})`;

type Bases = Record<ReservationStatusKey, string>;

/**
 * Each status is a base colour from the scope's own tokens; its wash is that base over the card,
 * its words the scope's ink where one exists (else the base pushed toward black or white).
 */
const derivedScheme = ({
  bases,
  fills = {},
  inks,
  dots,
  washPercent,
  inkToward,
  inkPercent,
  completed,
}: {
  bases: Bases;
  /** Where the base itself is too light for an edge or a dot (3:1). */
  fills?: Partial<Record<ReservationStatusKey, string>>;
  inks: Partial<Record<ReservationStatusKey, string>>;
  dots: Record<StatusDotKey, string>;
  washPercent: number;
  inkToward: "black" | "white";
  inkPercent: number;
  completed: StatusTokens;
}): StatusScheme => {
  const statuses = {} as StatusScheme["statuses"];
  for (const status of RESERVATION_STATUS_KEYS) {
    const base = bases[status];
    statuses[status] =
      status === "completed"
        ? completed
        : {
            fill: fills[status] ?? base,
            soft: mix(base, washPercent, "var(--card)"),
            text: inks[status] ?? mix(base, inkPercent, inkToward),
          };
  }
  return { statuses, dots };
};

// Back office: Graphical's colours themselves (color-1, success, warning, error, neutrals), so an
// edit in the editor moves the statuses. The violet of a quote is color-1 toward error, the
// orange of a refusal error toward warning, a declined quote that violet greyed.
const GRAPHICAL_BO_BASES: Bases = {
  pending: "var(--warning)",
  quote: mix("var(--color-1)", 65, "var(--error)"),
  confirmed: "var(--success)",
  ongoing: "var(--color-1)",
  completed: "var(--neutral-7)",
  cancelled: "var(--error)",
  rejected: mix("var(--error)", 55, "var(--warning)"),
  declined: mix(mix("var(--color-1)", 65, "var(--error)"), 35, "var(--neutral-7)"),
};

const GRAPHICAL_BO_INKS: Partial<Record<ReservationStatusKey, string>> = {
  pending: "var(--warning-ink)",
  confirmed: "var(--success-ink)",
  ongoing: "var(--info-ink)",
  cancelled: "var(--destructive-ink)",
};

// Storefront: the store's own semantic tokens (success, warning, destructive, info, muted), never
// Graphical's neutrals or Outremer, which the storefront does not wear.
const GRAPHICAL_SF_BASES: Bases = {
  pending: "var(--warning)",
  quote: mix("var(--info)", 65, "var(--destructive)"),
  confirmed: "var(--success)",
  ongoing: "var(--info)",
  completed: "var(--muted-foreground)",
  cancelled: "var(--destructive)",
  rejected: mix("var(--destructive)", 55, "var(--warning)"),
  declined: mix(mix("var(--info)", 65, "var(--destructive)"), 35, "var(--muted-foreground)"),
};

// The store's info ink reads 4.4:1 on its own wash by day and 4.1:1 by night: pushed a step.
const GRAPHICAL_SF_INKS = {
  light: {
    pending: "var(--warning-ink)",
    confirmed: "var(--success-ink)",
    ongoing: mix("var(--info-ink)", 85, "black"),
    cancelled: "var(--destructive-ink)",
  },
  dark: {
    pending: "var(--warning-ink)",
    confirmed: "var(--success-ink)",
    ongoing: mix("var(--info-ink)", 70, "white"),
    cancelled: "var(--destructive-ink)",
  },
} as const;

// The warning fill reads 1.9:1 on white: by day its edge and dot take it a step deeper.
const deepWarning = mix("var(--warning)", 75, "black");

const graphicalDots = (
  bases: Bases,
  mode: "light" | "dark",
  doneDot: string,
): Record<StatusDotKey, string> => ({
  pending: mode === "light" ? deepWarning : bases.pending,
  quote: bases.quote,
  confirmed: bases.confirmed,
  ongoing: bases.ongoing,
  done: doneDot,
  cancelled: bases.cancelled,
});

const GRAPHICAL_PALETTE = {
  backOffice: {
    light: derivedScheme({
      bases: GRAPHICAL_BO_BASES,
      fills: { pending: deepWarning },
      inks: GRAPHICAL_BO_INKS,
      dots: graphicalDots(GRAPHICAL_BO_BASES, "light", "var(--neutral-7)"),
      washPercent: 12,
      inkToward: "black",
      inkPercent: 75,
      completed: { fill: "var(--neutral-7)", soft: "var(--neutral-3)", text: "var(--neutral-8)" },
    }),
    dark: derivedScheme({
      bases: GRAPHICAL_BO_BASES,
      inks: GRAPHICAL_BO_INKS,
      // neutral-7 reads 3.0:1 on the night stone: the done dot and edge take neutral-8.
      dots: graphicalDots(GRAPHICAL_BO_BASES, "dark", "var(--neutral-8)"),
      washPercent: 20,
      inkToward: "white",
      inkPercent: 55,
      completed: { fill: "var(--neutral-8)", soft: "var(--neutral-4)", text: "var(--neutral-9)" },
    }),
  },
  storefront: {
    light: derivedScheme({
      bases: GRAPHICAL_SF_BASES,
      fills: { pending: deepWarning },
      inks: GRAPHICAL_SF_INKS.light,
      dots: graphicalDots(GRAPHICAL_SF_BASES, "light", "var(--muted-foreground)"),
      washPercent: 12,
      inkToward: "black",
      inkPercent: 75,
      completed: {
        fill: "var(--muted-foreground)",
        soft: "var(--muted)",
        text: "var(--muted-foreground)",
      },
    }),
    dark: derivedScheme({
      bases: GRAPHICAL_SF_BASES,
      inks: GRAPHICAL_SF_INKS.dark,
      dots: graphicalDots(GRAPHICAL_SF_BASES, "dark", "var(--muted-foreground)"),
      washPercent: 20,
      inkToward: "white",
      inkPercent: 55,
      completed: {
        fill: "var(--muted-foreground)",
        soft: "var(--muted)",
        text: "var(--foreground)",
      },
    }),
  },
};

// --- Today's values (globals.css), for the side-by-side ----------------------------------------

const ACTUEL_STOREFRONT_LIGHT: StatusScheme = {
  statuses: {
    pending: {
      fill: "oklch(84.6% 0.173 85.6deg)",
      soft: "oklch(0.96 0.024 85.568)",
      text: "oklch(0.46 0.12 85.568)",
    },
    quote: {
      fill: "oklch(0.556 0.183 305.86)",
      soft: "oklch(0.96 0.024 305.86)",
      text: "oklch(0.427 0.158 305.86)",
    },
    confirmed: {
      fill: "oklch(0.595 0.123 157.68)",
      soft: "oklch(0.96 0.024 157.68)",
      text: "oklch(0.402 0.106 157.68)",
    },
    ongoing: {
      fill: "oklch(0.649 0.193 251.78)",
      soft: "oklch(0.96 0.024 251.78)",
      text: "oklch(0.421 0.15 251.78)",
    },
    completed: {
      fill: "oklch(0.643 0 89.876)",
      soft: "oklch(0.96 0 89.876)",
      text: "oklch(0.426 0 89.876)",
    },
    cancelled: {
      fill: "oklch(0.689 0.192 44.745)",
      soft: "oklch(0.96 0.024 44.745)",
      text: "oklch(0.472 0.13 44.745)",
    },
    rejected: {
      fill: "oklch(0.626 0.193 23.026)",
      soft: "oklch(0.96 0.024 23.026)",
      text: "oklch(0.468 0.164 23.026)",
    },
    declined: {
      fill: "oklch(0.617 0.208 346.003)",
      soft: "oklch(0.96 0.024 346.003)",
      text: "oklch(0.462 0.168 346.003)",
    },
  },
};

const ACTUEL_STOREFRONT_DARK: StatusScheme = {
  statuses: {
    pending: {
      fill: "oklch(84.6% 0.173 85.6deg)",
      soft: "oklch(0.33 0.062 85.568 / 65%)",
      text: "oklch(0.858 0.143 85.568)",
    },
    quote: {
      fill: "oklch(0.694 0.174 305.86)",
      soft: "oklch(0.32 0.105 305.86 / 65%)",
      text: "oklch(0.779 0.139 305.86)",
    },
    confirmed: {
      fill: "oklch(0.704 0.133 157.68)",
      soft: "oklch(0.32 0.082 157.68 / 65%)",
      text: "oklch(0.782 0.116 157.68)",
    },
    ongoing: {
      fill: "oklch(0.714 0.174 251.78)",
      soft: "oklch(0.32 0.105 251.78 / 65%)",
      text: "oklch(0.786 0.147 251.78)",
    },
    completed: {
      fill: "oklch(0.704 0 89.876)",
      soft: "oklch(0.32 0 89.876 / 60%)",
      text: "oklch(0.772 0 89.876)",
    },
    cancelled: {
      fill: "oklch(0.749 0.171 44.745)",
      soft: "oklch(0.33 0.082 44.745 / 65%)",
      text: "oklch(0.813 0.132 44.745)",
    },
    rejected: {
      fill: "oklch(0.702 0.178 23.026)",
      soft: "oklch(0.32 0.1 23.026 / 65%)",
      text: "oklch(0.786 0.143 23.026)",
    },
    declined: {
      fill: "oklch(0.704 0.184 346.003)",
      soft: "oklch(0.32 0.1 346.003 / 65%)",
      text: "oklch(0.787 0.145 346.003)",
    },
  },
};

/** The back office's recipe today: fill L 0.58, wash L 0.965, words L 0.47 (dark 0.72/0.32/0.84). */
const actuelLagon = (mode: "light" | "dark"): StatusScheme => {
  const [fillL, softL, textL] = mode === "light" ? [0.58, 0.965, 0.47] : [0.72, 0.32, 0.84];
  const [softShare, textShare] = mode === "light" ? [0.17, 0.8] : [0.4, 0.6];
  const softAlpha = mode === "light" ? "" : " / 65%";
  const tone = (c: number, h: number, fill = fillL): StatusTokens => ({
    fill: `oklch(${fill} ${c} ${h})`,
    soft: `oklch(${softL} ${round(c * softShare)} ${h}${softAlpha})`,
    text: `oklch(${textL} ${round(c * textShare)} ${h})`,
  });
  const red = tone(0.17, 22);
  const stone = tone(0.006, 75);
  return {
    statuses: {
      pending: tone(0.15, 70, mode === "light" ? 0.78 : 0.72),
      quote: tone(0.17, 295),
      confirmed: tone(0.13, 158),
      ongoing: tone(0.17, 262),
      completed: stone,
      cancelled: red,
      rejected: red,
      declined: stone,
    },
    dots:
      mode === "light"
        ? {
            pending: "oklch(0.62 0.15 65)",
            quote: "oklch(0.58 0.17 295)",
            confirmed: "oklch(0.58 0.13 158)",
            ongoing: "oklch(0.58 0.17 262)",
            done: "oklch(0.58 0.006 75)",
            cancelled: "oklch(0.58 0.17 22)",
          }
        : {
            pending: "oklch(0.76 0.15 65)",
            quote: "oklch(0.76 0.17 295)",
            confirmed: "oklch(0.76 0.13 158)",
            ongoing: "oklch(0.76 0.17 262)",
            done: "oklch(0.76 0.006 75)",
            cancelled: "oklch(0.76 0.17 22)",
          },
  };
};

// --- The four sets -----------------------------------------------------------------------------

export const STATUS_PALETTES: readonly StatusPalette[] = [
  {
    id: "actuel",
    label: "Actuel",
    idea: "Les valeurs de globals.css aujourd'hui : en back-office une teinte par état (refusée = annulée, refusé = terminée), en boutique les anciennes couleurs Louez.",
    covers: {
      pending: "ambre",
      quote: "violet",
      confirmed: "jade",
      ongoing: "bleu",
      completed: "lagon",
      cancelled: "grenat",
      rejected: "grenat",
      declined: "ardoise",
    },
    storefront: { light: ACTUEL_STOREFRONT_LIGHT, dark: ACTUEL_STOREFRONT_DARK },
    backOffice: { light: actuelLagon("light"), dark: actuelLagon("dark") },
  },
  {
    id: "ciels",
    label: "Ciels",
    idea: "Chaque état prend la teinte de sa couverture : Ambre, Violet, Jade, Bleu, Ardoise, Grenat, Terre cuite, Prune. Les deux familles se lisent : une demande refusée tire vers l'attente (terre cuite), un devis refusé vers le devis (prune).",
    covers: {
      pending: "ambre",
      quote: "violet",
      confirmed: "jade",
      ongoing: "bleu",
      completed: "ardoise",
      cancelled: "grenat",
      rejected: "terreCuite",
      declined: "prune",
    },
    storefront: CIELS_PALETTE,
    backOffice: CIELS_PALETTE,
  },
  {
    id: "graphical",
    label: "Graphical",
    idea: "Tirée de la palette de l'éditeur : warning, success, error, color-1 et les neutres, et leurs mélanges (devis = color-1 vers error, refus = error vers warning). Un réglage dans Graphical déplace les statuts. En boutique, les mêmes rôles lus sur les jetons de la boutique (info, destructive, muted).",
    covers: {
      pending: "ambre",
      quote: "violet",
      confirmed: "jade",
      ongoing: "outremer",
      completed: "ardoise",
      cancelled: "corail",
      rejected: "terreCuite",
      declined: "prune",
    },
    storefront: GRAPHICAL_PALETTE.storefront,
    backOffice: GRAPHICAL_PALETTE.backOffice,
  },
  {
    id: "contraste",
    label: "Contraste",
    idea: "Pour lire un planning chargé : les teintes Okabe-Ito (orange, pourpre, vert bleuté, bleu, vermillon), chacune à sa propre clarté, et des lavis plus francs. Les états se séparent aussi en protanopie et en deutéranopie ; terminé et refusé passent au gris.",
    covers: {
      pending: "ambre",
      quote: "prune",
      confirmed: "jade",
      ongoing: "bleu",
      completed: "ardoise",
      cancelled: "corail",
      rejected: "corail",
      declined: "ardoise",
    },
    storefront: CONTRASTE_PALETTE,
    backOffice: CONTRASTE_PALETTE,
  },
];

export const STATUS_PALETTE_IDS = STATUS_PALETTES.map((palette) => palette.id);

export const isStatusPaletteId = (value: string | null | undefined): value is StatusPaletteId =>
  STATUS_PALETTES.some((palette) => palette.id === value);

/** The proposals the switcher can turn on (`actuel` is the absence of one). */
export const STATUS_PALETTE_PROPOSALS = STATUS_PALETTES.filter(
  (palette) => palette.id !== "actuel",
);

// --- CSS ---------------------------------------------------------------------------------------

/** A scheme as custom-property declarations, one per line. */
export const statusSchemeDeclarations = (scheme: StatusScheme, indent = "  "): string => {
  const lines: string[] = [];
  for (const status of RESERVATION_STATUS_KEYS) {
    const tokens = scheme.statuses[status];
    lines.push(`--reservation-${status}: ${tokens.fill};`);
    lines.push(`--reservation-${status}-soft: ${tokens.soft};`);
    lines.push(`--reservation-${status}-text: ${tokens.text};`);
  }
  if (scheme.dots) {
    for (const dot of STATUS_DOT_KEYS) lines.push(`--status-dot-${dot}: ${scheme.dots[dot]};`);
  }
  return lines.map((line) => `${indent}${line}`).join("\n");
};

/** A scheme as an inline style object (the design-system page's side-by-side columns). */
export const statusSchemeStyle = (scheme: StatusScheme): Record<string, string> => {
  const style: Record<string, string> = {};
  for (const status of RESERVATION_STATUS_KEYS) {
    const tokens = scheme.statuses[status];
    style[`--reservation-${status}`] = tokens.fill;
    style[`--reservation-${status}-soft`] = tokens.soft;
    style[`--reservation-${status}-text`] = tokens.text;
  }
  if (scheme.dots) {
    for (const dot of STATUS_DOT_KEYS) style[`--status-dot-${dot}`] = scheme.dots[dot];
  }
  return style;
};

const CIEL_FILE: Record<Ciel, string> = {
  braise: "braise",
  prune: "prune",
  jade: "jade",
  violet: "violet",
  mousse: "mousse",
  outremer: "outremer",
  bleu: "bleu",
  lagon: "lagon",
  ambre: "ambre",
  terreCuite: "terre-cuite",
  corail: "corail",
  grenat: "grenat",
  ardoise: "ardoise",
  nuit: "nuit",
};

/**
 * The dev stylesheet's text. Selectors start at `:root[data-statuts=…]` so they outweigh
 * globals.css: storefront `:root` / `.light` (0,1,0) and `.dark` (0,1,0) lose to (0,2,0)-(0,4,0);
 * back office `.theme-lagon` (0,1,0) and `.dark .theme-lagon` (0,2,0) lose to (0,3,0)-(0,4,0).
 * The back-office rules come after and weigh more, so on <html> (which wears both scopes in the
 * back office) they win. A status cover's still is swapped through `--sky-image` on its
 * `[data-status-cover]` span, over the `.sky-ciel-*` class (0,1,0).
 */
export const buildStatusPaletteStylesheet = (): string => {
  const blocks: string[] = [];
  for (const palette of STATUS_PALETTE_PROPOSALS) {
    const root = `:root[${STATUS_PALETTE_ATTRIBUTE}="${palette.id}"]`;
    blocks.push(
      `/* ${palette.label} */`,
      `${root},\n${root} .light:not(.theme-lagon) {\n${statusSchemeDeclarations(palette.storefront.light)}\n}`,
      `${root}.dark,\n${root} .dark:not(.theme-lagon) {\n${statusSchemeDeclarations(palette.storefront.dark)}\n}`,
      `${root}.theme-lagon,\n${root} .theme-lagon {\n${statusSchemeDeclarations(palette.backOffice.light)}\n}`,
      `${root}.dark.theme-lagon,\n${root}.dark .theme-lagon,\n${root} .dark .theme-lagon,\n${root} .dark.theme-lagon {\n${statusSchemeDeclarations(palette.backOffice.dark)}\n}`,
      RESERVATION_STATUS_KEYS.map(
        (status) =>
          `${root} [data-status-cover="${status}"] {\n  --sky-image: url("/images/textures/ciels/${CIEL_FILE[palette.covers[status]]}.webp");\n}`,
      ).join("\n"),
    );
  }
  return `${blocks.join("\n\n")}\n`;
};
