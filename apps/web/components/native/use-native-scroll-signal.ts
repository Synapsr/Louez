"use client";

import { useEffect } from "react";

import { usePathname } from "next/navigation";

import { sendShellSignal } from "@/lib/native/bridge";

import { isScrolledToTop } from "./util.native-page";

/** `scroll`: whether the page shows its top (Android's pull-to-refresh only works there). */
export function useNativeScrollSignal() {
  const pathname = usePathname();

  useEffect(() => {
    let atTop = isScrolledToTop();
    let frame = 0;
    sendShellSignal("scroll", { atTop });

    const check = () => {
      frame = 0;
      const next = isScrolledToTop();
      if (next === atTop) return;
      atTop = next;
      sendShellSignal("scroll", { atTop });
    };
    // Capture: the dashboard's content box scrolls too, from `md` up.
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });

    return () => {
      document.removeEventListener("scroll", onScroll, { capture: true });
      if (frame) cancelAnimationFrame(frame);
    };
  }, [pathname]);
}
