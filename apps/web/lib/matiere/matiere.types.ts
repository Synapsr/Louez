/**
 * The settings of a Matière sky, as the studio exports its Ciel look (lib/matieres/): only the
 * keys the runtime reads are named, an exported look carries more.
 */
export interface MatiereSettings {
  /** The colours, hex, six at most: where the sky starts, its light, where it ends. */
  palette: readonly string[];
  /** Each colour's share of the fallback colour (1 each by default). */
  weights?: readonly number[];
  seed: number;
  /** How far the sky drifts along its loop (0 to 1.5). */
  motion: number;
  /** The blur's radius, as a share of the sky's longest side. */
  blur: number;
  /** The colour grade, in Oklab: neutral at 0 (1 for contrast and saturation). */
  exposure: number;
  contrast: number;
  saturation: number;
  /** Degrees. */
  hue: number;
  temp: number;
  tint: number;
  fade: number;
  /** How much the palette, from its darkest colour to its lightest, maps the sky's lightness. */
  gradMap: number;
  halation: number;
  vignette: number;
  /** The film grain drawn over the sky (0 for none), its size, and whether it moves. */
  grain: number;
  grainSize: number;
  grainAnimated: boolean;
  /** Seconds of one loop. */
  loop: number;
  /** Where in the loop the sky starts, from 0 to 1. */
  phase: number;
  /**
   * The sky's first frame as an image (a Ciel's still, `cielPoster`): what shows before the
   * canvas's first frame, and instead of it wherever the canvas cannot be drawn.
   */
  poster: string;
}

/** Why a mounted sky gave up its canvas for its poster. */
export type MatiereFallbackReason =
  /** The browser could not compile its programs. */
  | "shader"
  /** Its setup and first frame held the page longer than their budget. */
  | "slow-start"
  /** Too many of its last frames came late. */
  | "slow-frames"
  /** The browser took its WebGL context back. */
  | "context-lost"
  /** A frame could not be drawn: its context went, or the GPU cannot draw into its images. */
  | "draw"
  /**
   * Its context was freed for another sky, the page holding as many as it may: the only reason
   * a sky may be mounted again, the next time it moves.
   */
  | "evicted";

export interface MountMatiereOptions {
  /** Off, the sky holds its frame. */
  animated: boolean;
  /** Called once the sky has removed its canvas and freed its context, its poster showing again. */
  onFallback: (reason: MatiereFallbackReason) => void;
}

export interface MatiereHandle {
  setAnimated: (animated: boolean) => void;
  /** Removes the canvas and frees its context. */
  destroy: () => void;
}
