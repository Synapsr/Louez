"use client";

import { type RefObject, useEffect, useEffectEvent, useRef, useState } from "react";

import { log } from "evlog/next/client";

import { useMediaQuery } from "@/hooks/use-media-query";
import { loadMatiere } from "@/lib/matiere/load-matiere";
import type { MatiereHandle, MatiereSettings } from "@/lib/matiere/matiere.types";
import { whenIdle } from "@/lib/utils/util.when-idle";

/**
 * Runs the Matière runtime in `ref`'s element. It starts when the sky starts moving, once the
 * element has a size, the page is shown and idle, and holds its frame while the sky stops. All
 * of it is checked again right before the runtime makes its WebGL context: the idle wait and the
 * chunk may take seconds, and a sky that stopped moving, a page hidden or an element emptied
 * meanwhile waits for them to come back.
 */
export const useMatiereRuntime = (
  ref: RefObject<HTMLElement | null>,
  settings: MatiereSettings,
  animated: boolean,
) => {
  const handle = useRef<MatiereHandle | null>(null);
  /** Tries again to start the runtime, while it waits for the sky to move. */
  const retry = useRef<(() => void) | null>(null);
  // Server snapshot: no match, so the server and the first paint show the poster only.
  const motionAllowed = useMediaQuery("(prefers-reduced-motion: no-preference)");
  const moving = animated && motionAllowed;
  // Wanted from the first time the sky moves; after giving its context to another sky, from the
  // next time it starts moving.
  const [live, setLive] = useState(false);
  const [wasMoving, setWasMoving] = useState(false);
  if (moving !== wasMoving) {
    setWasMoving(moving);
    if (moving) setLive(true);
  }
  const isMoving = useEffectEvent(() => moving);

  useEffect(() => {
    const el = ref.current;
    if (!live || !el) return;
    let cancelled = false;
    let loading = false;
    let cancelIdle: (() => void) | null = null;
    let width = 0;
    let height = 0;
    // Hidden by CSS (display: none), the element has no size: it costs neither the chunk nor a
    // GPU context.
    const canDraw = () => isMoving() && !document.hidden && width > 0 && height > 0;

    const stopWaiting = () => {
      sized.disconnect();
      document.removeEventListener("visibilitychange", attempt);
      retry.current = null;
    };

    const start = ({ mountMatiere }: Awaited<ReturnType<typeof loadMatiere>>) => {
      loading = false;
      if (cancelled || !canDraw()) return;
      stopWaiting();
      handle.current = mountMatiere(el, settings, {
        animated: isMoving(),
        onFallback: (reason) => {
          handle.current = null;
          log.info({ action: "matiere_fallback", reason });
          if (reason === "evicted") setLive(false);
        },
      });
      if (!handle.current) log.info({ action: "matiere_fallback", reason: "unsupported" });
    };

    const attempt = () => {
      if (cancelled || loading || !canDraw()) return;
      loading = true;
      // Its own chunk, fetched once the page is idle: the poster holds the place meanwhile.
      cancelIdle = whenIdle(() => {
        cancelIdle = null;
        loadMatiere()
          .then(start)
          .catch((error: unknown) => {
            stopWaiting();
            log.warn({ action: "matiere_mount_failed", error: String(error) });
          });
      });
    };

    const sized = new ResizeObserver(([entry]) => {
      width = entry?.contentRect.width ?? 0;
      height = entry?.contentRect.height ?? 0;
      attempt();
    });
    sized.observe(el);
    document.addEventListener("visibilitychange", attempt);
    retry.current = attempt;
    return () => {
      cancelled = true;
      stopWaiting();
      cancelIdle?.();
      handle.current?.destroy();
      handle.current = null;
    };
  }, [ref, live, settings]);

  useEffect(() => {
    handle.current?.setAnimated(moving);
    if (moving) retry.current?.();
  }, [moving]);
};
