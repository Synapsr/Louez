import type { ReactNode } from "react";

import { ReeentWordmark } from "@/components/shared/reeent-wordmark";

/**
 * The rich-text tag of the reeent tiles' sentences: `<reeent>` is the
 * wordmark in reeent's own #ff5533 (`--reeent`; heavy and title-sized, it is
 * large text, where that orange passes 3:1) — a link to reeent when there is
 * one to go to, underlined on hover only. In a muted line (`inLine`) the
 * name is running text: 14px orange would not pass 4.5:1, so it stays in the
 * line's own colour, as the wordmark's own rule asks of running copy.
 */
export const reeentBannerTags = (reeentUrl: string | null, { inLine = false } = {}) => ({
  reeent: (chunks: ReactNode) =>
    inLine ? (
      chunks
    ) : reeentUrl ? (
      <a
        href={reeentUrl}
        target="_blank"
        rel="noreferrer"
        // `!`: the theme underlines every link inside a paragraph (globals.css);
        // the wordmark is told apart by its orange and weight, so the line
        // shows on hover only, in reeent's orange.
        className="focus-visible:ring-reeent corner-s underline-offset-3 no-underline! decoration-reeent! hover:underline! focus-visible:ring-2 focus-visible:outline-none"
      >
        <ReeentWordmark>{chunks}</ReeentWordmark>
      </a>
    ) : (
      <ReeentWordmark>{chunks}</ReeentWordmark>
    ),
});
