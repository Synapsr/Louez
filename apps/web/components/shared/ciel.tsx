"use client";

import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { cn } from "@louez/utils";

import { Matiere } from "@/components/shared/matiere";
import { useMediaQuery } from "@/hooks/use-media-query";
import { fallbackColor } from "@/lib/matiere/util.matiere-color";
import { type Ciel as CielName, cielMatter } from "@/lib/matieres/ciels";

/**
 * The still of each Matière Ciel (globals.css, `sky-ciel-*`): its poster (`cielPoster`). Written
 * out so every class can be found by name.
 */
export const CIEL_SKY_CLASS: Record<CielName, string> = {
  braise: "sky-ciel-braise",
  prune: "sky-ciel-prune",
  jade: "sky-ciel-jade",
  violet: "sky-ciel-violet",
  mousse: "sky-ciel-mousse",
  outremer: "sky-ciel-outremer",
  bleu: "sky-ciel-bleu",
  lagon: "sky-ciel-lagon",
  ambre: "sky-ciel-ambre",
  terreCuite: "sky-ciel-terre-cuite",
  corail: "sky-ciel-corail",
  grenat: "sky-ciel-grenat",
  ardoise: "sky-ciel-ardoise",
  nuit: "sky-ciel-nuit",
};

/**
 * One live sky per view. Every animated Ciel joins this stack when it comes into view and leaves
 * it when it goes out; only the last one to arrive moves (a dialog's head over the page, a page's
 * hero over the sidebar's card, the specimen scrolled to), the others hold their frame, and move
 * again once it is gone.
 */
const liveSkies: symbol[] = [];
const liveListeners = new Set<() => void>();
const subscribeLive = (listener: () => void) => {
  liveListeners.add(listener);
  return () => liveListeners.delete(listener);
};
const announceLive = () => {
  for (const listener of liveListeners) listener();
};

const useLiveSlot = (ref: RefObject<HTMLElement | null>, enabled: boolean) => {
  const [id] = useState(() => Symbol("ciel"));
  useEffect(() => {
    const el = ref.current;
    if (!enabled || !el) return;
    const leave = () => {
      const index = liveSkies.indexOf(id);
      if (index === -1) return;
      liveSkies.splice(index, 1);
      announceLive();
    };
    const seen = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) {
        if (!liveSkies.includes(id)) {
          liveSkies.push(id);
          announceLive();
        }
      } else {
        leave();
      }
    });
    seen.observe(el);
    return () => {
      seen.disconnect();
      leave();
    };
  }, [enabled, id, ref]);
  return useSyncExternalStore(
    subscribeLive,
    () => enabled && liveSkies.at(-1) === id,
    () => false,
  );
};

interface CielProps {
  name: CielName;
  /**
   * Draws the sky live with Matière over its still. Off (the default), the still alone. Only one
   * moves at a time: the last one to come into view holds the others on their frame.
   */
  animated?: boolean;
  /**
   * A colour laid over the sky, still or live, under its grain (CSS, as `--sky-veil`): the light
   * veil a text needs to read on it. By night `.dark .sky` dims every sky already; a veil given
   * here replaces that one, so give its night value too (a `var()` set by a `dark:` class).
   */
  veil?: string;
  /** Seconds of one breath of a live sky (the look's own: 36). Shorter moves more. */
  loop?: number;
  className?: string;
  children?: ReactNode;
}

/**
 * A Matière Ciel as the ground of its children, always under the grain (globals.css, `.sky`).
 *
 * Static (the default) is pure CSS: the server's HTML is the final picture. Use it everywhere a
 * page shows several skies side by side (lists, avatars, covers).
 *
 * Animated draws the sky live with the Matière runtime, for a view's hero or head. The server and
 * a reduced-motion system get the still only, and so does every browser where the runtime gives
 * up (no hardware WebGL, a failed chunk, a page it would slow down): the still (the runtime's
 * poster) stays. The canvas sits under the veil and the grain, so a live sky looks like its
 * still, grain included.
 *
 * Words on a ciel need a measured veil or white words checked at the sky's lightest pixel
 * (4.5:1 at least).
 */
export const Ciel = ({ name, animated = false, veil, loop, className, children }: CielProps) => {
  // Server snapshot: no match, so the server (and the first paint) render the still only.
  const motionAllowed = useMediaQuery("(prefers-reduced-motion: no-preference)");
  const live = animated && motionAllowed;
  const ref = useRef<HTMLDivElement>(null);
  const moving = useLiveSlot(ref, live);
  // The runtime paints the same still as its poster until its first frame. Memoised: a new
  // settings object would mount the runtime again.
  const settings = useMemo(
    () => ({
      ...cielMatter(name, loop ? { loop } : {}),
      // The grain is the still's own (`.sky::after`), laid over the canvas: the runtime's finer,
      // flickering grain would double it and read as noise.
      grain: 0,
    }),
    [loop, name],
  );

  return (
    <div
      ref={ref}
      className={cn("sky relative isolate overflow-hidden", CIEL_SKY_CLASS[name], className)}
      // While the canvas holds the picture, the sky's own layer keeps only the veil (globals.css).
      data-sky-live={live ? "" : undefined}
      style={
        {
          // The sky's mean colour, under its still while the still loads: never a blank panel.
          backgroundColor: fallbackColor(settings.palette, settings.weights),
          ...(veil ? { "--sky-veil": veil } : {}),
        } as CSSProperties
      }
    >
      {/* Under the sky's veil and grain (both z-index -1): -2. */}
      {live ? (
        <Matiere settings={settings} animated={moving} className="absolute inset-0 -z-2" />
      ) : null}
      {children}
    </div>
  );
};
