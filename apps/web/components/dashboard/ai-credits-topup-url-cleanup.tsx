"use client";

import { useEffect } from "react";

/**
 * Takes `?topup=` out of the address once its banner is on screen, so a reload
 * or a shared link does not announce the same payment again. The banner itself
 * stays until the next navigation: it was rendered with the page.
 */
export const AiCreditsTopupUrlCleanup = () => {
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("topup")) return;
    url.searchParams.delete("topup");
    window.history.replaceState(
      window.history.state,
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
  }, []);

  return null;
};
