// What the design-system board lists. Token names come from
// graphical/generated/theme.css (Graphical) and the `.theme-lagon` blocks of
// packages/ui/src/styles/globals.css (the app's roles); class names are
// written out in full so Tailwind generates them.

export type DesignSystemNavItem = {
  id: string;
  label: string;
  children?: readonly { id: string; label: string }[];
};

export const DESIGN_SYSTEM_NAV: readonly DesignSystemNavItem[] = [
  {
    id: "couleurs",
    label: "Couleurs",
    children: [
      { id: "couleurs-graphical", label: "Palette Graphical" },
      { id: "couleurs-roles", label: "Rôles" },
      { id: "couleurs-signaux", label: "Signaux" },
      { id: "couleurs-reservations", label: "Réservations" },
      { id: "statuts-palettes", label: "Palettes de statuts" },
      { id: "couleurs-autres", label: "Données, reeent, verre" },
    ],
  },
  { id: "typographie", label: "Typographie" },
  { id: "espacements", label: "Espacements" },
  { id: "formes", label: "Arrondis, bordures, ombres" },
  { id: "mouvement", label: "Mouvement" },
  { id: "ciels", label: "Ciels" },
  {
    id: "composants",
    label: "Composants",
    children: [
      { id: "composants-actions", label: "Boutons, badges, tuiles" },
      { id: "composants-messages", label: "Alertes, cartes, chiffres" },
      { id: "composants-saisie", label: "Champs" },
      { id: "composants-choix", label: "Choix" },
      { id: "composants-listes", label: "Listes et dates" },
      { id: "composants-structure", label: "En-têtes, lignes, clé-valeur" },
      { id: "composants-progression", label: "Jauges, étapes, barres" },
      { id: "composants-fenetres", label: "Fenêtres" },
      { id: "composants-flottants", label: "Menus et bulles" },
      { id: "composants-toasts", label: "Toasts" },
      { id: "composants-navigation", label: "Navigation" },
      { id: "composants-donnees", label: "Données, médias, copie" },
    ],
  },
  {
    id: "motifs",
    label: "Motifs Louez",
    children: [
      { id: "motifs-etats", label: "États de réservation" },
      { id: "motifs-vides", label: "États vides" },
      { id: "motifs-dialogues", label: "Dialogues Ciel" },
      { id: "motifs-offres", label: "Tuiles d'offre" },
      { id: "motifs-ia", label: "Visages de l'IA" },
      { id: "motifs-tableau", label: "Tableau de bord" },
      { id: "motifs-lignes", label: "Lignes et réglages" },
      { id: "motifs-absents", label: "Non rendus ici" },
    ],
  },
  {
    id: "laisse-de-cote",
    label: "Laissé de côté",
    children: [
      { id: "laisse-de-cote-primitives", label: "Primitives à créer" },
      { id: "laisse-de-cote-decisions", label: "Décisions de design" },
      { id: "laisse-de-cote-jetons", label: "Jetons manquants" },
      { id: "laisse-de-cote-comportement", label: "Comportement" },
      { id: "laisse-de-cote-menage", label: "Ménage restant" },
    ],
  },
];

/** A utility class painted on a sample, and what the browser resolved for it. */
export type InkSample = {
  label: string;
  className: string;
  measure: "color" | "background";
  note: string;
  text?: string;
};

export type TokenGroup = {
  title: string;
  /** An anchor for the nav's sub-entries. */
  id?: string;
  note?: string;
  tokens: readonly string[];
  /** Utility classes read live under the swatches, when they paint another token. */
  inks?: readonly InkSample[];
};

/** Graphical's fourteen colours, as the editor's colour panel lists them (gui/themes.md). */
export const GRAPHICAL_COLORS = [
  "color-1",
  "neutral-1",
  "neutral-2",
  "neutral-3",
  "neutral-4",
  "neutral-5",
  "neutral-6",
  "neutral-7",
  "neutral-8",
  "neutral-9",
  "neutral-10",
  "success",
  "warning",
  "error",
] as const;

/** The levels Graphical generates from each colour, folded away on the board. */
export const GRAPHICAL_COLOR_LEVELS = ["-translucent", "-transparent"] as const;

/** The app's roles as `.theme-lagon` defines them: aliases of Graphical's colours, or kept as authored. */
export const ROLE_GROUPS: readonly TokenGroup[] = [
  {
    title: "Surfaces",
    note: "--card, --muted et --foreground portent ce que faisaient --popover, --secondary, --well et les --*-foreground retirés.",
    tokens: [
      "--background",
      "--foreground",
      "--card",
      "--muted",
      "--muted-foreground",
      "--well-hover",
      "--accent",
      "--photo-ground",
      "--inverse",
      "--inverse-foreground",
      "--stage",
      "--stage-foreground",
    ],
  },
  {
    title: "Actions et lignes",
    note: "L'action principale est l'encre ; --primary-hover remplace --action-hover. --control borde un interrupteur, une case ou un radio décoché.",
    tokens: [
      "--primary",
      "--primary-ink",
      "--primary-foreground",
      "--primary-hover",
      "--control",
      "--border",
      "--input",
      "--ring",
    ],
  },
  {
    title: "Barre latérale",
    note: "Le sol de la navigation ; ses survols et son anneau lisent --accent et --ring.",
    tokens: ["--sidebar", "--sidebar-current", "--sidebar-border"],
  },
  {
    title: "Tons de marque",
    note: "Back-office seulement : les moments marketing (offres, nouveautés, sur-titre), jamais un contrôle.",
    tokens: ["--brand-outremer", "--brand-ember", "--brand-stone", "--brand-eyebrow"],
  },
];

// Text utilities that paint another token than their name: globals.css
// (@layer utilities) maps text-success/-warning/-destructive/-info to the
// -ink tokens, and text-primary to --primary-ink in dark .theme-lagon.
const SIGNAL_INKS: readonly InkSample[] = [
  {
    label: "text-success",
    className: "text-success text-body-l font-medium",
    measure: "color",
    note: "lit --success-ink",
    text: "Caution restituée",
  },
  {
    label: "bg-success",
    className: "bg-success h-8 corner-m",
    measure: "background",
    note: "lit --success",
  },
  {
    label: "text-warning",
    className: "text-warning text-body-l font-medium",
    measure: "color",
    note: "lit --warning-ink",
    text: "Retour en retard",
  },
  {
    label: "bg-warning",
    className: "bg-warning h-8 corner-m",
    measure: "background",
    note: "lit --warning",
  },
  {
    label: "text-destructive",
    className: "text-destructive text-body-l font-medium",
    measure: "color",
    note: "lit --destructive-ink",
    text: "Paiement refusé",
  },
  {
    label: "bg-destructive",
    className: "bg-destructive h-8 corner-m",
    measure: "background",
    note: "lit --destructive",
  },
  {
    label: "text-info",
    className: "text-info text-body-l font-medium",
    measure: "color",
    note: "lit --info-ink",
    text: "Nouveau",
  },
  {
    label: "bg-info",
    className: "bg-info h-8 corner-m",
    measure: "background",
    note: "lit --info",
  },
  {
    label: "text-primary",
    className: "text-primary text-body-l font-medium",
    measure: "color",
    note: "clair : --primary ; sombre : --primary-ink",
    text: "Voir la réservation",
  },
  {
    label: "bg-primary",
    className: "bg-primary h-8 corner-m",
    measure: "background",
    note: "lit --primary",
  },
];

/** Each signal as a fill (grounds, borders, icons), an ink (its words) and what reads on the fill. */
export const SIGNAL_GROUP: TokenGroup = {
  id: "couleurs-signaux",
  title: "Signaux : fond, encre, lisible sur",
  note: "text-success, text-warning, text-destructive et text-info peignent l'encre (--*-ink), pas le fond : le vert, l'ambre et le rouge vifs ne tiennent pas en texte. bg-, border-, fill- et les icônes ([&>svg]:) gardent le fond. --*-foreground se lit posé sur le fond. En back-office l'info est Outremer (color-1) ; en boutique un bleu fixe, jamais la couleur de la boutique.",
  inks: SIGNAL_INKS,
  tokens: [
    "--info",
    "--info-ink",
    "--info-foreground",
    "--success",
    "--success-ink",
    "--success-foreground",
    "--warning",
    "--warning-ink",
    "--warning-foreground",
    "--destructive",
    "--destructive-ink",
    "--destructive-foreground",
    "--rating",
  ],
};

export const RESERVATION_STATUSES = [
  "pending",
  "quote",
  "confirmed",
  "ongoing",
  "completed",
  "cancelled",
  "rejected",
  "declined",
] as const;

const RESERVATION_SHADES = ["", "-soft", "-text"] as const;

export const RESERVATION_GROUPS: readonly TokenGroup[] = [
  {
    id: "couleurs-reservations",
    title: "Réservations",
    note: "Huit états, chacun un fond (bloc, liseré, point du planning), un lavis (barre du planning, pastille de la boutique) et ses mots. Rejected et declined gardent leurs jetons même quand leur valeur est celle d'un autre. Valeurs d'aujourd'hui, gardées dans la vague 3 : les propositions sont plus bas.",
    tokens: RESERVATION_STATUSES.flatMap((status) =>
      RESERVATION_SHADES.map((shade) => `--reservation-${status}${shade}`),
    ),
  },
  {
    title: "Points d'état",
    note: "Le point d'un badge de statut en back-office : la pilule reste en pierre, la couleur vit dans le point.",
    tokens: [
      "--status-dot-pending",
      "--status-dot-quote",
      "--status-dot-confirmed",
      "--status-dot-ongoing",
      "--status-dot-done",
      "--status-dot-cancelled",
    ],
  },
];

/** Colours outside the roles: data, reeent's palette, the glass icons, the inks that never flip. */
export const OTHER_COLOR_GROUPS: readonly TokenGroup[] = [
  {
    id: "couleurs-autres",
    title: "Graphiques et saisons",
    note: "Gardés tels quels (fixed dans le role map). chart-3 à chart-5 sont retirés : rien ne les lisait.",
    tokens: ["--chart-1", "--chart-2", "--season-1", "--season-2", "--season-3", "--season-4"],
  },
  {
    title: "reeent",
    note: "La marque partenaire, copiée de son thème dans app/globals.css, hors Graphical et sans version sombre : son encre et ses gris chauds, et Lueur, l'orange de son r.",
    tokens: [
      "--color-reeent-ink",
      "--color-reeent-ink-2",
      "--color-reeent-text-2",
      "--color-reeent-well",
      "--color-reeent-line-strong",
      "--color-lueur-50",
      "--color-lueur-100",
      "--color-lueur-200",
      "--color-lueur-300",
      "--color-lueur-400",
      "--color-lueur-500",
      "--color-lueur-600",
      "--color-lueur-700",
      "--color-lueur-800",
      "--color-lueur-900",
    ],
  },
  {
    title: "Verre des illustrations",
    note: "Nucleo Glass : l'encre et la vitre des icônes de verre (états vides, cartes d'offre). Les --nc-* en sont les alias que lisent les SVG.",
    tokens: [
      "--glass-ink-1",
      "--glass-ink-2",
      "--glass-pane-1",
      "--glass-pane-2",
      "--glass-rim",
      "--nc-gradient-1-color-1",
      "--nc-gradient-1-color-2",
      "--nc-gradient-2-color-1",
      "--nc-gradient-2-color-2",
      "--nc-light",
    ],
  },
  {
    title: "Encres fixes",
    note: "Back-office, littérales, les mêmes de jour et de nuit : la pilule blanche sur un Ciel (pierre-100), la scène de recadrage (pierre-950), le bout pâle du dégradé d'accueil (ecume-soft).",
    tokens: ["--pierre-100", "--pierre-950", "--ecume-soft"],
  },
];

/** What Graphical generates around its colours: folded on the board, read on demand. */
export const GENERATED_COLOR_GROUPS: readonly TokenGroup[] = [
  {
    title: "Lisible sur… (on-*)",
    tokens: [
      "--on-color-1",
      ...Array.from({ length: 10 }, (_, index) => `--on-neutral-${index + 1}`),
      "--on-success",
      "--on-warning",
      "--on-error",
    ],
  },
  {
    title: "Rôles de commodité (--cte-*)",
    note: "Les rôles résolus que gui/foundations.md nomme, redéfinis en sombre.",
    tokens: [
      "--cte-canvas",
      "--cte-surface",
      "--cte-surface-muted",
      "--cte-text",
      "--cte-text-muted",
      "--cte-border",
      "--cte-accent",
      "--cte-accent-text",
      "--cte-danger",
      "--cte-focus",
    ],
  },
  {
    title: "Composants Graphical",
    tokens: [
      "--color-none",
      "--border-default-color",
      "--option-badge-background",
      "--option-badge-foreground",
      "--navigation-active-foreground",
      "--emphasis-chart-fill",
    ],
  },
];

/** Theme settings that are not colors, shown as their declaration. */
export const GRAPHICAL_SETTING_TOKENS = [
  "--focus-ring-outline",
  "--surface-raised-image",
  "--surface-recessed-image",
  "--icon-stroke-width",
  "--theme-icon-family",
  "--theme-icon-style",
] as const;

export type TypeStep = { step: string; className: string };

export type TypeRole = {
  id: "body" | "display" | "data";
  label: string;
  note: string;
  sample: string;
  steps: readonly TypeStep[];
};

export const TYPE_ROLES: readonly TypeRole[] = [
  {
    id: "body",
    label: "Body",
    note: "font-body + text-body-*",
    sample: "Vélo électrique rendu, caution restituée",
    steps: [
      { step: "xxs", className: "font-body text-body-xxs" },
      { step: "xs", className: "font-body text-body-xs" },
      { step: "s", className: "font-body text-body-s" },
      { step: "m", className: "font-body text-body-m" },
      { step: "l", className: "font-body text-body-l" },
      { step: "xl", className: "font-body text-body-xl" },
      { step: "xxl", className: "font-body text-body-xxl" },
    ],
  },
  {
    id: "display",
    label: "Display",
    note: "font-display + text-display-*",
    sample: "Réservations",
    steps: [
      { step: "xxs", className: "font-display text-display-xxs" },
      { step: "xs", className: "font-display text-display-xs" },
      { step: "s", className: "font-display text-display-s" },
      { step: "m", className: "font-display text-display-m" },
      { step: "l", className: "font-display text-display-l" },
      { step: "xl", className: "font-display text-display-xl" },
      { step: "xxl", className: "font-display text-display-xxl" },
    ],
  },
  {
    id: "data",
    label: "Data",
    note: "font-data + text-body-* (le thème n'a pas d'échelle data : la police seule change)",
    sample: "R-2412 · 135,00 € · 12/12",
    steps: [
      { step: "xxs", className: "font-data text-body-xxs" },
      { step: "xs", className: "font-data text-body-xs" },
      { step: "s", className: "font-data text-body-s" },
      { step: "m", className: "font-data text-body-m" },
      { step: "l", className: "font-data text-body-l" },
      { step: "xl", className: "font-data text-body-xl" },
      { step: "xxl", className: "font-data text-body-xxl" },
    ],
  },
];

export type WeightSample = {
  label: string;
  note: string;
  classNames: Record<TypeRole["id"], string>;
};

export const WEIGHT_SAMPLES: readonly WeightSample[] = [
  {
    label: "font-regular",
    note: "texte courant",
    classNames: {
      body: "font-body font-regular",
      display: "font-display font-regular",
      data: "font-data font-regular",
    },
  },
  {
    label: "font-medium",
    note: "titres et libellés",
    classNames: {
      body: "font-body font-medium",
      display: "font-display font-medium",
      data: "font-data font-medium",
    },
  },
  {
    label: "font-heavy",
    note: "accent",
    classNames: {
      body: "font-body font-heavy",
      display: "font-display font-heavy",
      data: "font-data font-heavy",
    },
  },
  {
    label: "font-semibold",
    note: "lit --weight-body-heavy dans .theme-lagon",
    classNames: {
      body: "font-body font-semibold",
      display: "font-display font-semibold",
      data: "font-data font-semibold",
    },
  },
  {
    label: "font-bold",
    note: "heavy + 60 dans .theme-lagon",
    classNames: {
      body: "font-body font-bold",
      display: "font-display font-bold",
      data: "font-data font-bold",
    },
  },
];

export type HeadingSampleSpec = { level: 1 | 2 | 3; className: string; text: string };

/** Headings as the app writes them, some with a weight the `.theme-lagon` rule overrides. */
export const HEADING_SAMPLES: readonly HeadingSampleSpec[] = [
  { level: 1, className: "text-display-m font-heavy", text: "Réservations" },
  { level: 2, className: "text-display-xs font-semibold", text: "Paiements de la semaine" },
  { level: 3, className: "text-body-l font-heavy", text: "Caution et acompte" },
];

export const EXTRA_FAMILIES = [
  { label: "font-urbanist", className: "font-urbanist" },
  { label: "font-brand", className: "font-brand" },
] as const;

export const TRACKING_SAMPLES = [
  { label: "tracking-xs", className: "tracking-xs" },
  { label: "tracking-s", className: "tracking-s" },
  { label: "tracking-m", className: "tracking-m" },
  { label: "tracking-l", className: "tracking-l" },
  { label: "tracking-xl", className: "tracking-xl" },
] as const;

export type MeasuredStep = { label: string; note?: string; className: string };

export const SPACE_STEPS: readonly MeasuredStep[] = [
  { label: "space-zero", className: "w-(--space-zero)" },
  { label: "space-xxs", className: "w-(--space-xxs)" },
  { label: "space-xs", className: "w-(--space-xs)" },
  { label: "space-s", className: "w-(--space-s)" },
  { label: "space-m", className: "w-(--space-m)" },
  { label: "space-l", className: "w-(--space-l)" },
  { label: "space-xl", className: "w-(--space-xl)" },
  { label: "space-xxl", className: "w-(--space-xxl)" },
];

/**
 * install/install-report.md, « Spacing multiples »: past XXL, written as a
 * multiple of it. The counts are a snapshot taken at install time.
 */
export const SPACE_MULTIPLES: readonly MeasuredStep[] = [
  { label: "XXL × 1.25", note: "16 usages", className: "w-[calc(var(--space-xxl)*1.25)]" },
  { label: "XXL × 4/3", note: "159 usages", className: "w-[calc(var(--space-xxl)*4/3)]" },
  { label: "XXL × 1.5", note: "21 usages", className: "w-[calc(var(--space-xxl)*1.5)]" },
  { label: "XXL × 5/3", note: "39 usages", className: "w-[calc(var(--space-xxl)*5/3)]" },
  { label: "XXL × 1.75", note: "8 usages", className: "w-[calc(var(--space-xxl)*1.75)]" },
  { label: "XXL × 2", note: "58 usages", className: "w-[calc(var(--space-xxl)*2)]" },
  { label: "XXL × 2.25", note: "3 usages", className: "w-[calc(var(--space-xxl)*2.25)]" },
  { label: "XXL × 7/3", note: "14 usages", className: "w-[calc(var(--space-xxl)*7/3)]" },
  { label: "XXL × 8/3", note: "14 usages", className: "w-[calc(var(--space-xxl)*8/3)]" },
  { label: "XXL × 10/3", note: "5 usages", className: "w-[calc(var(--space-xxl)*10/3)]" },
  { label: "XXL × 3.5", note: "1 usage", className: "w-[calc(var(--space-xxl)*3.5)]" },
  { label: "XXL × 4", note: "7 usages", className: "w-[calc(var(--space-xxl)*4)]" },
  { label: "XXL × 14/3", note: "1 usage", className: "w-[calc(var(--space-xxl)*14/3)]" },
  { label: "XXL × 6", note: "2 usages", className: "w-[calc(var(--space-xxl)*6)]" },
  { label: "XXL × 20/3", note: "1 usage", className: "w-[calc(var(--space-xxl)*20/3)]" },
];

export const CORNER_STEPS: readonly MeasuredStep[] = [
  { label: "corner-zero", className: "corner-zero" },
  { label: "corner-xs", className: "corner-xs" },
  { label: "corner-s", className: "corner-s" },
  { label: "corner-m", className: "corner-m", note: "--radius" },
  { label: "corner-l", className: "corner-l" },
  { label: "corner-xl", className: "corner-xl" },
  { label: "corner-full", className: "corner-full" },
];

export const EDGE_STEPS: readonly MeasuredStep[] = [
  { label: "edge-none", className: "edge-none border-border" },
  { label: "edge-s", className: "edge-s border-border" },
  { label: "edge-m", className: "edge-m border-border" },
  { label: "edge-l", className: "edge-l border-border" },
];

/** The five levels of the scale (globals.css, « Elevation »), hairline with its hover. */
export const ELEVATION_STEPS: readonly MeasuredStep[] = [
  { label: "shadow-none", note: "à plat", className: "shadow-none" },
  {
    label: "shadow-hairline",
    note: "bord d'un contrôle sans bordure, cadre en retrait",
    className: "shadow-hairline",
  },
  { label: "shadow-hairline-hover", note: "le même, survolé", className: "shadow-hairline-hover" },
  { label: "shadow-card", note: "une surface au repos", className: "shadow-card" },
  {
    label: "shadow-raised",
    note: "survol, menus, bulles, selects, toasts",
    className: "shadow-raised",
  },
  {
    label: "shadow-overlay",
    note: "dialogues, tiroirs, palette, barres flottantes, sur une photo",
    className: "shadow-overlay",
  },
];

/** The one exception to the scale: the white key of IconTile `key`, DialogIcon and StatusCover. */
export const KEY_SHADOW_STEP: MeasuredStep = {
  label: "shadow-key",
  note: "clé blanche, hors échelle",
  className: "shadow-key",
};

/**
 * Graphical's three shadows (the editor's Shadows panel): in the back office by day they feed
 * the scale (s under the hairline, m under raised, l under overlay); by night and on the
 * storefront the lifts are written in globals.css.
 */
export const GRAPHICAL_SHADOW_STEPS: readonly MeasuredStep[] = [
  { label: "shadow-s", note: "nourrit shadow-hairline", className: "shadow-s" },
  { label: "shadow-m", note: "nourrit shadow-raised", className: "shadow-m" },
  { label: "shadow-l", note: "nourrit shadow-overlay", className: "shadow-l" },
];

/** The rest of what Graphical generates for shadows: read nowhere in the app's own code. */
export const GRAPHICAL_OTHER_SHADOW_STEPS: readonly MeasuredStep[] = [
  { label: "--border-shadow-s", className: "shadow-(--border-shadow-s)" },
  { label: "--border-shadow-m", className: "shadow-(--border-shadow-m)" },
  { label: "--border-shadow-l", className: "shadow-(--border-shadow-l)" },
  { label: "--surface-raised-shadow", className: "shadow-(--surface-raised-shadow)" },
  { label: "--surface-recessed-shadow", className: "shadow-(--surface-recessed-shadow)" },
];

/** Outside the scale on purpose (globals.css, « Documented exceptions »). */
export const SHADOW_EXCEPTIONS: readonly { name: string; where: string }[] = [
  {
    name: "Bords de ton",
    where:
      "la tuile de ligne de l'accueil, l'anneau tile-tone du Dialog, le filet currentColor des barres du planning (timeline-reservation-bar.tsx)",
  },
  {
    name: "Ombres portées sur des formes",
    where: "filter drop-shadow : mobile-tab-bar, map-pin-marker, storefront-preview",
  },
  {
    name: "Illustrations en CSS Modules",
    where: "feature-intro *.module.css, ai-mascot, advisor-visual",
  },
  {
    name: "Mouvement et outils",
    where: "app/globals.css : ai-glow, pulse, recadrage",
  },
  {
    name: "Photos et nuanciers",
    where:
      "l'anneau intérieur des photos (shared-image), les bords des pastilles de couleur (brand-color-field, variant-color-picker, unit-tracking-editor)",
  },
  {
    name: "Reflets et états des primitives",
    where:
      "les shadow-[…] des primitives de @louez/ui (31, dans 19 fichiers) : reflet 1 px, focus, anneau inset ; à nommer (voir « Recettes nommées »)",
  },
];

/** What still sits outside the scale and should move onto it. Counted on 10 déc. 2026. */
export const SHADOW_TO_MIGRATE: readonly { name: string; count: number; where: string }[] = [
  {
    name: "shadow-lg/5 des fenêtres boutique",
    count: 4,
    where:
      "packages/ui : dialog, command, sheet, drawer (gardées en boutique dans la vague 3 ; en Lagon elles passent à shadow-overlay)",
  },
  {
    name: "shadow-sm",
    count: 8,
    where:
      "notification-template-sheet ×2, sms-preview ×2, sketch-home-page ×2 (maquettes), whats-new-video-player (barre sur la vidéo, à décider), onboarding storefront-preview",
  },
  {
    name: "shadow-xl, shadow-2xl",
    count: 3,
    where:
      "sms-preview, sketch-browser-frame, sketch-phone-frame (cadres d'appareil des maquettes)",
  },
  {
    name: "Ombres arbitraires dans l'app",
    count: 3,
    where:
      "sketch-home-page.tsx:165, theme-storefront-preview.tsx:22, voice-miniature.tsx:47 (la connexion, finie, garde les siennes)",
  },
  {
    name: "Bouton du comparateur photo",
    count: 1,
    where:
      "ai-credits/perks/photo-compare.tsx:92 : shadow-overlay posé sur 32 px efface son ombre, à trancher",
  },
];

/** Tailwind's own radius scale, derived from --radius in @louez/ui: measured beside corner-*. */
export const LEGACY_RADIUS_STEPS: readonly MeasuredStep[] = [
  { label: "rounded-sm", className: "rounded-sm" },
  { label: "rounded-md", className: "rounded-md" },
  { label: "rounded-lg", className: "rounded-lg" },
  { label: "rounded-xl", className: "rounded-xl" },
  { label: "rounded-2xl", className: "rounded-2xl" },
  { label: "rounded-3xl", className: "rounded-3xl" },
  { label: "rounded-4xl", className: "rounded-4xl" },
];

/** Tailwind's default shadows, measured to show what the scale replaces. */
export const LEGACY_SHADOW_STEPS: readonly MeasuredStep[] = [
  { label: "shadow-xs", note: "Tailwind", className: "shadow-xs" },
  { label: "shadow-sm", note: "Tailwind", className: "shadow-sm" },
  { label: "shadow-md", note: "Tailwind", className: "shadow-md" },
  { label: "shadow-lg", note: "Tailwind", className: "shadow-lg" },
  { label: "shadow-xl", note: "Tailwind", className: "shadow-xl" },
  { label: "shadow-2xl", note: "Tailwind", className: "shadow-2xl" },
];

/** One side or corner at a time: corner-t/b/l/r, corner-tl…, edge-t/b/l/r/x/y. */
export const DIRECTIONAL_CORNERS: readonly MeasuredStep[] = [
  { label: "corner-t-xl", className: "corner-t-xl" },
  { label: "corner-b-xl", className: "corner-b-xl" },
  { label: "corner-l-xl", className: "corner-l-xl" },
  { label: "corner-r-xl", className: "corner-r-xl" },
  { label: "corner-tl-xl", className: "corner-tl-xl" },
  { label: "corner-br-xl", className: "corner-br-xl" },
];

export const DIRECTIONAL_EDGES: readonly MeasuredStep[] = [
  { label: "edge-t-l", className: "edge-t-l" },
  { label: "edge-b-l", className: "edge-b-l" },
  { label: "edge-l-l", className: "edge-l-l" },
  { label: "edge-r-l", className: "edge-r-l" },
  { label: "edge-x-l", className: "edge-x-l" },
  { label: "edge-y-l", className: "edge-y-l" },
];

/** Graphical's motion (theme.css), read as declared. */
export const MOTION_TOKENS = [
  "--motion-duration",
  "--motion-easing",
  "--motion-large-duration",
  "--motion-large-easing",
  "--motion-popup-scale",
  "--motion-press-distance",
  "--motion-enabled",
  "--motion-type",
  "--motion-bounce",
] as const;

export type MotionLane = { label: string; note: string; className: string };

/** Each lane moves a dot with one curve: Graphical's small and large, then the app's. */
export const MOTION_LANES: readonly MotionLane[] = [
  {
    label: "Petit (Graphical)",
    note: "contrôles, menus, bulles",
    className: "duration-(--motion-duration) ease-(--motion-easing)",
  },
  {
    label: "Grand (Graphical)",
    note: "dialogues, tiroirs, toasts",
    className: "duration-(--motion-large-duration) ease-(--motion-large-easing)",
  },
  {
    label: "ease-lagon",
    note: "arrivées, survols, validations",
    className: "duration-(--motion-large-duration) ease-lagon",
  },
  {
    label: "ease-lagon-glide",
    note: "panneaux qui voyagent",
    className: "duration-(--motion-large-duration) ease-lagon-glide",
  },
];

export type CielSample = { label: string; note: string; className: string };

/**
 * The collection: the thirteen Matière Ciels (lib/matieres/ciels.ts, docs/design/DA.md « Ciels »),
 * each drawn still by its `sky-ciel-*` class (the sky's first frame, under the grain). Written
 * out: components/shared/ciel.tsx is a client module, its CIEL_SKY_CLASS cannot be read on the
 * server.
 */
export const COLLECTION_CIELS: readonly CielSample[] = [
  { label: "Braise", note: "sky-ciel-braise", className: "sky sky-ciel-braise" },
  { label: "Prune", note: "sky-ciel-prune", className: "sky sky-ciel-prune" },
  { label: "Nuit", note: "sky-ciel-nuit · l'IA", className: "sky sky-ciel-nuit" },
  { label: "Jade", note: "sky-ciel-jade", className: "sky sky-ciel-jade" },
  { label: "Violet", note: "sky-ciel-violet", className: "sky sky-ciel-violet" },
  { label: "Mousse", note: "sky-ciel-mousse", className: "sky sky-ciel-mousse" },
  { label: "Outremer", note: "sky-ciel-outremer", className: "sky sky-ciel-outremer" },
  { label: "Bleu", note: "sky-ciel-bleu", className: "sky sky-ciel-bleu" },
  {
    label: "Lagon",
    note: "sky-ciel-lagon · boutique, locations",
    className: "sky sky-ciel-lagon",
  },
  { label: "Ambre", note: "sky-ciel-ambre · argent, offres", className: "sky sky-ciel-ambre" },
  {
    label: "Terre cuite",
    note: "sky-ciel-terre-cuite · Mise en route",
    className: "sky sky-ciel-terre-cuite",
  },
  { label: "Corail", note: "sky-ciel-corail", className: "sky sky-ciel-corail" },
  { label: "Grenat", note: "sky-ciel-grenat", className: "sky sky-ciel-grenat" },
  { label: "Ardoise", note: "sky-ciel-ardoise", className: "sky sky-ciel-ardoise" },
];

/**
 * The status card's cover (StatusCover in reservations/[id]/status-cover.tsx, DA.md « Carte d'état
 * d'une réservation »): each status's Ciel today. The proposals swap them (#statuts-palettes).
 */
export const STATUS_CIELS: readonly CielSample[] = [
  { label: "En attente", note: "Ambre", className: "sky sky-ciel-ambre" },
  { label: "Paiement en cours", note: "Bleu (une attente)", className: "sky sky-ciel-bleu" },
  { label: "Confirmée", note: "Jade", className: "sky sky-ciel-jade" },
  { label: "En cours", note: "Bleu", className: "sky sky-ciel-bleu" },
  { label: "Terminée", note: "Lagon", className: "sky sky-ciel-lagon" },
  { label: "Annulée", note: "Grenat", className: "sky sky-ciel-grenat" },
  { label: "Refusée", note: "Grenat", className: "sky sky-ciel-grenat" },
  { label: "Devis envoyé", note: "Violet", className: "sky sky-ciel-violet" },
  { label: "Devis refusé", note: "Ardoise", className: "sky sky-ciel-ardoise" },
];
