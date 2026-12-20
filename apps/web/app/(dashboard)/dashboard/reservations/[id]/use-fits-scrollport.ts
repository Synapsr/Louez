"use client";

import { type RefObject, useEffect, useState } from "react";

/**
 * Whether an element fits, with `margin` above and below, in the dashboard's
 * scroll area (`[data-dashboard-content]`, else the window). The reservation's
 * right column stays in view only then: taller, a sticky column would hide its
 * own end until the page's end.
 */
export const useFitsScrollport = (
  ref: RefObject<HTMLElement | null>,
  margin: number,
  enabled = true,
) => {
  const [fits, setFits] = useState(true);

  useEffect(() => {
    const element = ref.current;
    if (!enabled || !element) return;
    const scroller = element.closest<HTMLElement>("[data-dashboard-content]");
    const measure = () => {
      const room = scroller?.clientHeight ?? window.innerHeight;
      setFits(element.offsetHeight + margin * 2 <= room);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    if (scroller) observer.observe(scroller);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [ref, margin, enabled]);

  return fits;
};
