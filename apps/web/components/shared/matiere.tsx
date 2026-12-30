"use client";

import { type ReactNode, useRef } from "react";

import { cn } from "@louez/utils";

import type { MatiereSettings } from "@/lib/matiere/matiere.types";
import { fallbackColor } from "@/lib/matiere/util.matiere-color";

import { useMatiereRuntime } from "./use-matiere-runtime";

interface MatiereProps {
  /** A sky's settings (lib/matieres/ciels.ts). */
  settings: MatiereSettings;
  /** Off, a sky that has moved holds its frame; one that has not moved yet shows its poster. */
  animated?: boolean;
  className?: string;
  children?: ReactNode;
}

/**
 * A Matière sky drawn live as the background of its children: <Ciel animated> draws its skies
 * with it. The server sends its poster (its still, over a flat colour of its palette); in the
 * browser, once the sky is meant to move and the page is idle, the runtime loads on its own and
 * draws over the poster, under the children. The poster takes the blur of `--sky-poster-blur`,
 * when set; the canvas never does.
 *
 * The poster alone shows under reduced motion, until the sky first moves, while its element is
 * hidden (display: none, as the login panel below lg) or its page is, and for good where the
 * browser has no hardware WebGL2 that compiles in the background, when the runtime's chunk
 * fails, or once the runtime gives up: its programs fail, a frame cannot be drawn, its context
 * is lost, or it holds the page too long (lib/matiere/mount-matiere.ts). A sky whose context
 * goes to a newer one, the page holding as many as it may, shows its poster until it next moves.
 */
export const Matiere = ({ settings, animated = true, className, children }: MatiereProps) => {
  const ref = useRef<HTMLDivElement>(null);
  useMatiereRuntime(ref, settings, animated);

  return (
    <div
      ref={ref}
      className={cn("relative isolate overflow-hidden", className)}
      // The poster and its colour are data, one per sky: no class can name them.
      style={{ backgroundColor: fallbackColor(settings.palette, settings.weights) }}
    >
      {/* Under the runtime's canvas, and gone once the canvas has faded in (globals.css). */}
      <div
        aria-hidden="true"
        data-matiere-poster=""
        className="matiere-poster"
        style={{ backgroundImage: `url(${settings.poster})` }}
      />
      {children}
    </div>
  );
};
