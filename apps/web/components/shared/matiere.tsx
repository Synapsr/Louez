"use client";

import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from "react";

import { log } from "evlog/next/client";

import { cn } from "@louez/utils";

import { useMediaQuery } from "@/hooks/use-media-query";
import type { MatiereHandle, MatiereSettings } from "@/lib/matiere/matiere.types";
import { fallbackColor } from "@/lib/matiere/util.matiere-color";
import { whenIdle } from "@/lib/utils/util.when-idle";

interface MatiereProps {
  /** A sky's settings (lib/matieres/ciels.ts). */
  settings: MatiereSettings;
  /** Off, a sky that has moved holds its frame; one that has not moved yet shows its poster. */
  animated?: boolean;
  className?: string;
  children?: ReactNode;
}

/**
 * A Matière sky drawn live as the background of its children. The server sends its poster (its
 * first frame, as a small image, over a flat colour of its palette); in the browser, once the
 * sky is meant to move and the page is idle, the runtime loads on its own and draws over the
 * poster, under the children.
 *
 * The poster alone shows under reduced motion, until the sky first moves, while its element is
 * hidden (display: none, as the login panel below lg), and for good where the browser has no
 * hardware WebGL2 that compiles in the background, when the runtime's chunk fails, or once the
 * runtime gives up: its programs fail, a frame cannot be drawn, its context is lost, or it holds
 * the page too long (lib/matiere/mount-matiere.ts).
 */
export const Matiere = ({ settings, animated = true, className, children }: MatiereProps) => {
  const ref = useRef<HTMLDivElement>(null);
  const handle = useRef<MatiereHandle | null>(null);
  // Server snapshot: no match, so the server and the first paint show the poster only.
  const motionAllowed = useMediaQuery("(prefers-reduced-motion: no-preference)");
  const moving = animated && motionAllowed;
  // The runtime starts the first time the sky moves; it then holds its frame when it stops.
  const [live, setLive] = useState(false);
  if (moving && !live) setLive(true);
  const isMoving = useEffectEvent(() => moving);

  useEffect(() => {
    const el = ref.current;
    if (!live || !el) return;
    let cancelled = false;
    let cancelIdle: (() => void) | null = null;
    const mount = () => {
      // Its own chunk, fetched once the page is idle: the poster holds the place meanwhile.
      import("@/lib/matiere/mount-matiere")
        .then(({ mountMatiere }) => {
          if (cancelled) return;
          handle.current = mountMatiere(el, settings, {
            animated: isMoving(),
            onFallback: (reason) => {
              handle.current = null;
              log.info({ action: "matiere_fallback", reason });
            },
          });
          if (!handle.current) log.info({ action: "matiere_fallback", reason: "unsupported" });
        })
        .catch((error: unknown) => {
          log.warn({ action: "matiere_mount_failed", error: String(error) });
        });
    };
    // Mount once the host has a size: hidden by CSS, it costs neither the chunk nor a GPU context.
    const sized = new ResizeObserver(([entry]) => {
      if (!entry || entry.contentRect.width === 0 || entry.contentRect.height === 0) return;
      sized.disconnect();
      cancelIdle = whenIdle(mount);
    });
    sized.observe(el);
    return () => {
      cancelled = true;
      sized.disconnect();
      cancelIdle?.();
      handle.current?.destroy();
      handle.current = null;
    };
  }, [live, settings]);

  useEffect(() => {
    handle.current?.setAnimated(moving);
  }, [moving]);

  return (
    <div
      ref={ref}
      className={cn("relative isolate bg-cover bg-center", className)}
      // The poster and its colour are data, one per sky: no class can name them.
      style={{
        backgroundColor: fallbackColor(settings.palette, settings.weights),
        backgroundImage: `url(${settings.poster})`,
      }}
    >
      {children}
    </div>
  );
};
