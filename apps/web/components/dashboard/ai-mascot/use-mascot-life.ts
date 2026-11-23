"use client";

import { type RefObject, useEffect } from "react";

import { BLINK_MS, nextBlinkDelay, nextGlance, nextGlanceDelay } from "./util.mascot-motion";

/**
 * Random blinks and glances. Writes `data-blink` and the `--mascot-gx/gy`
 * custom properties on the host; the CSS does the easing. Runs only while the
 * mascot is on screen, never under reduced motion, and resets on cleanup.
 */
export const useMascotLife = (ref: RefObject<HTMLElement | null>, active: boolean) => {
  useEffect(() => {
    const host = ref.current;
    if (!host || !active) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let blinkTimer: ReturnType<typeof setTimeout> | undefined;
    let openTimer: ReturnType<typeof setTimeout> | undefined;
    let glanceTimer: ReturnType<typeof setTimeout> | undefined;
    let running = false;

    const blink = () => {
      host.dataset.blink = "";
      openTimer = setTimeout(() => delete host.dataset.blink, BLINK_MS);
      blinkTimer = setTimeout(blink, nextBlinkDelay() * 1000);
    };
    const glance = () => {
      const [x, y] = nextGlance();
      host.style.setProperty("--mascot-gx", String(x));
      host.style.setProperty("--mascot-gy", String(y));
      glanceTimer = setTimeout(glance, nextGlanceDelay() * 1000);
    };

    const start = () => {
      if (running) return;
      running = true;
      blinkTimer = setTimeout(blink, nextBlinkDelay() * 1000);
      glanceTimer = setTimeout(glance, nextGlanceDelay() * 1000);
    };
    const stop = () => {
      running = false;
      clearTimeout(blinkTimer);
      clearTimeout(openTimer);
      clearTimeout(glanceTimer);
      delete host.dataset.blink;
      host.style.removeProperty("--mascot-gx");
      host.style.removeProperty("--mascot-gy");
    };

    if (typeof IntersectionObserver === "undefined") {
      start();
      return stop;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) start();
          else stop();
        }
      },
      { rootMargin: "80px" },
    );
    observer.observe(host);

    return () => {
      observer.disconnect();
      stop();
    };
  }, [ref, active]);
};
