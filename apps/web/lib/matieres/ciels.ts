import cielLook from "./ciel-look.matiere.json";

/**
 * Matière's skies (the studio's « Ciel » presets, src/presets.js): one look (ciel-look, exported
 * from Ciel · Violet) in fourteen palettes, each [where it starts, its light, where it ends], and
 * the seed the studio gives each. `sondine` are sondine.app's skies, `pistes` the ones drawn for
 * Louez. Each one's still is its poster (`cielPoster`).
 */
export const CIELS = {
  braise: { name: "Braise", set: "sondine", seed: 11, palette: ["#e98a3a", "#b8e2f2", "#2596be"] },
  prune: { name: "Prune", set: "sondine", seed: 18, palette: ["#7a2a6b", "#d9839f", "#2a1238"] },
  jade: { name: "Jade", set: "sondine", seed: 25, palette: ["#12705f", "#7fc9ab", "#0c2b30"] },
  violet: { name: "Violet", set: "sondine", seed: 32, palette: ["#5a3fcf", "#a993ee", "#1c1640"] },
  mousse: { name: "Mousse", set: "sondine", seed: 39, palette: ["#4f6b3a", "#b5c788", "#1d2816"] },
  outremer: {
    name: "Outremer",
    set: "pistes",
    seed: 71,
    palette: ["#3841d0", "#89b1fa", "#141544"],
  },
  bleu: { name: "Bleu", set: "pistes", seed: 78, palette: ["#1256b2", "#73baea", "#0e1d40"] },
  lagon: { name: "Lagon", set: "pistes", seed: 85, palette: ["#166f7e", "#80d1d2", "#062835"] },
  ambre: { name: "Ambre", set: "pistes", seed: 92, palette: ["#a06604", "#e5c786", "#391f0e"] },
  terreCuite: {
    name: "Terre cuite",
    set: "pistes",
    seed: 99,
    palette: ["#9a4825", "#e2ae88", "#361812"],
  },
  corail: { name: "Corail", set: "pistes", seed: 106, palette: ["#c34f49", "#f0b9a4", "#3f181f"] },
  grenat: { name: "Grenat", set: "pistes", seed: 113, palette: ["#881f38", "#d48da0", "#2f0c1c"] },
  ardoise: {
    name: "Ardoise",
    set: "pistes",
    seed: 120,
    palette: ["#4a6076", "#adc1cf", "#171f2e"],
  },
  /** The AI's sky: a warm black crossed by an amber light, « premium dark ». It breathes slower
   * than the others (a 56 s loop against the look's 36): calmer, it reads as more premium. */
  nuit: {
    name: "Nuit",
    set: "pistes",
    seed: 141,
    palette: ["#1f1206", "#eea24a", "#060403"],
    loop: 56,
  },
} as const satisfies Record<
  string,
  {
    name: string;
    set: "sondine" | "pistes";
    seed: number;
    palette: readonly string[];
    /** Seconds of one breath when live, when the sky has its own pace (the look's: 36). */
    loop?: number;
  }
>;

export type Ciel = keyof typeof CIELS;

/**
 * A sky's still: its first frame, drawn by the runtime as a 960 × 640 WebP under
 * public/images/textures/ciels, named after the sky in kebab case (`terre-cuite.webp` for
 * Terre cuite). The live sky's poster and the `sky-ciel-*` classes' image (globals.css): redraw
 * it when a palette, a seed or the look changes.
 */
export const cielPoster = (ciel: Ciel) =>
  `/images/textures/ciels/${ciel.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}.webp`;

/** A sky's settings for the runtime: the shared look, its palette, its seed and its poster. */
export const cielMatter = (ciel: Ciel, overrides: { loop?: number } = {}) => {
  const sky: { palette: readonly string[]; seed: number; loop?: number } = CIELS[ciel];
  return {
    ...cielLook,
    palette: sky.palette,
    seed: sky.seed,
    poster: cielPoster(ciel),
    loop: overrides.loop ?? sky.loop ?? cielLook.loop,
  };
};
