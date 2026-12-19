// Types of the vendored Matière runtime (matiere-lite.min.js, see its header). They mirror the
// exports of src/lite/matiere-lite.js in the studio: update them when that file's API changes.

/**
 * A matter's settings, as the studio exports them (Exporter → Pour l'app → Réglages pour l'app).
 * Only the keys the app reads are named; the runtime reads the rest as they come.
 */
export interface MatiereSettings {
  /** The kind of matter: `pigments`, `photo`, `marbre`, `pinceau`, `passage`, `ciel`, `lumiere`. */
  source: string;
  /** The colours, hex. */
  palette: readonly string[];
  weights?: readonly number[];
  /** A tiny WebP (data: URL) shown before the first frame and where WebGL is missing. */
  poster?: string;
  animated?: boolean;
  /** Where in the loop a still matter stands, and where an animated one starts (0 to 1). */
  phase?: number;
  /** Length of the loop, in seconds. */
  loop?: number;
  [key: string]: unknown;
}

export interface MountMatiereOptions {
  /** Defaults to the settings' `animated`. Never moves when the system asks for reduced motion. */
  animated?: boolean;
  /** 60 by default; 30 halves the work on a page with many animated matters. */
  fps?: number;
  maxDpr?: number;
  /** Below 1 draws smaller (softer), for weak devices. */
  scale?: number;
  workMax?: number;
}

export interface MatiereHandle {
  update: (next: MatiereSettings) => void;
  setAnimated: (animated: boolean) => void;
  destroy: () => void;
}

/** The keys the runtime reads; anything else in a studio state is ignored. */
export declare const LITE_KEYS: readonly string[];

/** Keeps the keys the runtime reads from a full studio state. */
export declare const liteMatter: (state: Record<string, unknown>) => MatiereSettings;

/** A flat colour close to the matter (hex), shown when nothing else can be. */
export declare const fallbackColor: (
  matter: Pick<MatiereSettings, "palette" | "weights">,
) => string;

/** True when the browser can draw matters (WebGL2). Browser only. */
export declare const matiereSupported: () => boolean;

/**
 * Draws the matter as the element's background: a canvas prepended under its children
 * (z-index -1, the element gets `isolation: isolate`), the poster painted meanwhile.
 * Browser only.
 */
export declare const mountMatiere: (
  el: HTMLElement,
  matter: MatiereSettings,
  opts?: MountMatiereOptions,
) => MatiereHandle;

/** Lends the Lumières' engine (not bundled here); without it a Lumière shows as soft pigments. */
export declare const registerLumiere: (factory: (gl: WebGL2RenderingContext) => unknown) => void;
