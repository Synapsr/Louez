"use client";

import { useCallback, useLayoutEffect, useState, type RefObject } from "react";

import { canvasFont } from "@/lib/utils/util.canvas-font";

/** Room kept beside the text: canvas widths ignore kerning tweaks and tabular figures. */
const SAFETY_MARGIN_PX = 2;

let measuringContext: CanvasRenderingContext2D | null = null;

/** A 2D context to measure text with, or null where there is none (server, test DOM). */
const getMeasuringContext = () => {
  if (measuringContext) return measuringContext;
  if (typeof document === "undefined") return null;
  try {
    measuringContext = document.createElement("canvas").getContext("2d");
  } catch {
    measuringContext = null;
  }
  return measuringContext;
};

const pixels = (value: string) => Number.parseFloat(value) || 0;

/**
 * Which of `variants`, preferred first, fits on one line in `ref`'s box: the
 * first whose rendered width the box's content width holds, else the narrowest.
 * Kept current as the box resizes. Before the first measure, and wherever
 * the text cannot be measured (server render, no canvas, no ResizeObserver),
 * the first variant is used.
 */
export const useFittingVariant = (
  ref: RefObject<HTMLElement | null>,
  variants: readonly string[],
): number => {
  const [index, setIndex] = useState(0);
  // A string key: a fresh array of the same texts must not measure again.
  const key = variants.join("\u0000");

  const measure = useCallback(() => {
    const element = ref.current;
    const context = getMeasuringContext();
    if (!element || !context || variants.length < 2) {
      setIndex(0);
      return;
    }

    // A box out of the layout (hidden, not yet laid out) says nothing about the room.
    if (element.clientWidth <= 0) return;
    const style = getComputedStyle(element);
    const available = element.clientWidth - pixels(style.paddingLeft) - pixels(style.paddingRight);

    context.font = canvasFont(style);
    const widths = variants.map((text) => context.measureText(text).width + SAFETY_MARGIN_PX);
    const fits = widths.findIndex((width) => width <= available);
    // None fits: the narrowest, which the box then clips.
    setIndex(fits !== -1 ? fits : widths.indexOf(Math.min(...widths)));
    // `key` stands for `variants`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref, key]);

  const choosing = variants.length > 1;

  useLayoutEffect(() => {
    measure();
    const element = ref.current;
    if (!choosing || !element || typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(() => measure());
    observer.observe(element);
    // A web font changes every width once it lands: the first ones with
    // `ready`, any loaded later (a weight first used further down) with `loadingdone`.
    let active = true;
    const fonts = typeof document === "undefined" ? undefined : document.fonts;
    const remeasure = () => {
      if (active) measure();
    };
    fonts?.ready?.then(remeasure).catch(() => {});
    fonts?.addEventListener?.("loadingdone", remeasure);
    return () => {
      active = false;
      observer.disconnect();
      fonts?.removeEventListener?.("loadingdone", remeasure);
    };
  }, [choosing, measure, ref]);

  return Math.min(index, Math.max(variants.length - 1, 0));
};
