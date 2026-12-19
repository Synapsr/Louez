"use client";

import { type CSSProperties, type ReactNode, useEffect, useRef } from "react";

import { cn } from "@louez/utils";

import styles from "./feature-visual.module.css";

/** Width of the artboard every visual is drawn on (300px tall). */
const ART_WIDTH = 480;
/** Pause on the final frame before the loop starts again. */
const HOLD_MS = 1600;
/** Share of the visual that must be on screen for it to play. */
const VISIBLE_THRESHOLD = 0.35;

interface FeatureVisualProps {
  /**
   * When each step starts, in ms from the start of the loop. Step `n` sets
   * `data-s1`…`data-sn` on the frame; the visual's CSS keys on them.
   */
  steps: readonly number[];
  /** The artboard's ground (a gradient) and orb colours, from the visual's module. */
  artClassName: string;
  /** Called on every step change (0 on restart), for visuals that tick a value. */
  onStep?: (step: number) => void;
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}

/**
 * The frame of a feature visual. The visual is an image: a fixed 480×300
 * artboard scaled as a whole to the box, so it never reflows between desktop
 * and phone. It plays its steps, holds the final frame, then loops — only
 * while it is on screen. With reduced motion it shows the final frame, still.
 * Decorative: hidden from assistive tech, the copy beside it says it all.
 */
export const FeatureVisual = ({
  steps,
  artClassName,
  onStep,
  children,
  className,
  style,
}: FeatureVisualProps) => {
  const frameRef = useRef<HTMLDivElement>(null);
  const onStepRef = useRef(onStep);
  onStepRef.current = onStep;
  const stepsKey = steps.join(",");

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;

    const timings = stepsKey.split(",").map(Number);
    const lastStep = timings.length;
    let timers: ReturnType<typeof setTimeout>[] = [];

    const setStep = (step: number) => {
      for (let index = 1; index <= lastStep; index++) {
        frame.toggleAttribute(`data-s${index}`, index <= step);
      }
      onStepRef.current?.(step);
    };

    const stop = () => {
      timers.forEach(clearTimeout);
      timers = [];
    };

    const play = () => {
      stop();
      // Back to the first frame at once: no transition on the way back.
      frame.setAttribute("data-reset", "");
      setStep(0);
      void frame.offsetWidth;
      frame.removeAttribute("data-reset");
      timings.forEach((time, index) => {
        timers.push(setTimeout(() => setStep(index + 1), time));
      });
      timers.push(setTimeout(play, (timings[lastStep - 1] ?? 0) + HOLD_MS));
    };

    // Scale the artboard to the box.
    const scale = (width: number) => frame.style.setProperty("--k", String(width / ART_WIDTH));
    scale(frame.getBoundingClientRect().width);
    const resizeObserver =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver((entries) => {
            for (const entry of entries) scale(entry.contentRect.width);
          });
    resizeObserver?.observe(frame);

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) {
      setStep(lastStep);
      return () => resizeObserver?.disconnect();
    }

    if (typeof IntersectionObserver === "undefined") {
      play();
      return () => {
        stop();
        resizeObserver?.disconnect();
      };
    }

    let playing = false;
    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && !playing) {
            playing = true;
            play();
          } else if (!entry.isIntersecting && playing) {
            playing = false;
            stop();
          }
        }
      },
      { threshold: VISIBLE_THRESHOLD },
    );
    intersectionObserver.observe(frame);

    return () => {
      stop();
      intersectionObserver.disconnect();
      resizeObserver?.disconnect();
    };
  }, [stepsKey]);

  return (
    <div ref={frameRef} aria-hidden="true" className={cn(styles.frame, className)} style={style}>
      <div className={cn(styles.art, artClassName)}>
        <span className={cn(styles.orb, styles.orbA)} />
        <span className={cn(styles.orb, styles.orbB)} />
        {children}
      </div>
    </div>
  );
};

/** The shared pieces of an artboard (a white card, a muted line, a skeleton bar). */
export const featureVisualClasses = {
  paper: styles.paper,
  muted: styles.muted,
  skel: styles.skel,
};
