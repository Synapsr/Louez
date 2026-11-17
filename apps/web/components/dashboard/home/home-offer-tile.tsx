"use client";

import type { ReactNode } from "react";

import { cn } from "@louez/utils";

/** Whose offer it is, which colours the panel. `waiting`: reeent while Stripe checks. */
export type HomeOfferTone = "reeent" | "waiting" | "agent";

const PANEL: Record<HomeOfferTone, string> = {
  reeent:
    "bg-[radial-gradient(3.5rem_3.5rem_at_30%_25%,#ff8a6b,transparent_70%),linear-gradient(150deg,#ff6b4a,#e2401c)]",
  waiting:
    "bg-[radial-gradient(3.5rem_3.5rem_at_30%_25%,oklch(0.88_0.12_85),transparent_70%),linear-gradient(150deg,oklch(0.8_0.15_75),oklch(0.66_0.16_58))]",
  agent:
    "bg-[radial-gradient(3.5rem_3.5rem_at_30%_25%,var(--lagon-400),transparent_70%),linear-gradient(150deg,var(--lagon-500),var(--lagon-700))]",
};

interface HomeOfferTileProps {
  tone: HomeOfferTone;
  /** The brand's mark, drawn large on the panel. */
  mark: ReactNode;
  title: ReactNode;
  text: ReactNode;
  /** One action, written as a link under the text. */
  action?: ReactNode;
  /** The close button, in the corner. */
  dismiss?: ReactNode;
  className?: string;
}

/**
 * An offer on the home — reeent, an AI assistant — as a tile the width of a
 * card column: a solid panel in the brand's colours carries its mark and
 * draws the eye, the body stays calm (a title, a line, a link). Two offers
 * sit side by side, aligned on the cards below.
 */
export const HomeOfferTile = ({
  tone,
  mark,
  title,
  text,
  action,
  dismiss,
  className,
}: HomeOfferTileProps) => (
  <div
    className={cn(
      "bg-card shadow-card animate-in fade-in slide-in-from-top-1 relative grid min-w-0 grid-cols-[4.5rem_minmax(0,1fr)] overflow-hidden rounded-2xl duration-300 motion-reduce:animate-none",
      className,
    )}
  >
    <div className={cn("flex items-center justify-center", PANEL[tone])}>{mark}</div>
    <div className="flex min-w-0 flex-col justify-center gap-0.5 py-3 ps-3.5 pe-9">
      <p className="line-clamp-2 text-sm leading-snug font-bold">{title}</p>
      <p className="text-muted-foreground line-clamp-2 text-[0.8125rem] leading-snug">{text}</p>
      {action && <div className="mt-1 flex flex-wrap items-center gap-2">{action}</div>}
    </div>
    {dismiss && <div className="absolute end-2 top-2">{dismiss}</div>}
  </div>
);
