"use client";

import { useEffect } from "react";

/* Where a Lumière answers the pointer: the Lumière itself, or the card that
   carries it (a home offer tile, a reservation's status card). */
const HOST = ".sky:not(.sky-still), .sky-words-scope, [data-sky-host]";

/**
 * The Lumières lean toward the pointer. While a mouse is over a Lumière (or
 * the card that carries one), its position, from -1 to 1 on each axis, is
 * written in `--sky-x` / `--sky-y` on that host and `data-sky-lit` is set;
 * the CSS turns them into a small shift of the light and a brighter colour
 * (globals.css, « Lumières in motion »). One passive listener for the whole
 * app, a frame at most per move, nothing for touch or reduced motion.
 */
export const SkyPointer = () => {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let host: HTMLElement | null = null;
    let frame = 0;
    let last: PointerEvent | null = null;

    const release = (el: HTMLElement) => {
      el.style.removeProperty("--sky-x");
      el.style.removeProperty("--sky-y");
      el.removeAttribute("data-sky-lit");
    };

    const paint = () => {
      frame = 0;
      const event = last;
      if (!event) return;
      const target = event.target instanceof Element ? event.target : null;
      const next = target?.closest<HTMLElement>(HOST) ?? null;
      if (host && host !== next) release(host);
      host = next;
      if (!host) return;
      const rect = host.getBoundingClientRect();
      const x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      const y = ((event.clientY - rect.top) / rect.height) * 2 - 1;
      host.style.setProperty("--sky-x", x.toFixed(3));
      host.style.setProperty("--sky-y", y.toFixed(3));
      host.setAttribute("data-sky-lit", "");
    };

    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      last = event;
      if (!frame) frame = requestAnimationFrame(paint);
    };

    const onLeave = () => {
      if (host) release(host);
      host = null;
    };

    document.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      if (host) release(host);
    };
  }, []);

  return null;
};
