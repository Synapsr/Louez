"use client";

import type { ComponentType, ReactNode, Ref } from "react";

import { cn } from "@louez/utils";

/**
 * Whose offer it is, which colours the panel. `waiting`: reeent while Stripe
 * checks. `louez`: a step of Louez's own (test reservation, first product,
 * "Se faire connaître", the plan offer), in the same Louez blue as `agent`.
 */
export type HomeOfferTone = "reeent" | "waiting" | "agent" | "louez";

const LOUEZ_PANEL =
  "bg-[radial-gradient(3.5rem_3.5rem_at_30%_25%,var(--lagon-400),transparent_70%),linear-gradient(150deg,var(--lagon-500),var(--lagon-700))]";

const PANEL: Record<HomeOfferTone, string> = {
  reeent:
    "bg-[radial-gradient(3.5rem_3.5rem_at_30%_25%,#ff8a6b,transparent_70%),linear-gradient(150deg,#ff6b4a,#e2401c)]",
  waiting:
    "bg-[radial-gradient(3.5rem_3.5rem_at_30%_25%,oklch(0.88_0.12_85),transparent_70%),linear-gradient(150deg,oklch(0.8_0.15_75),oklch(0.66_0.16_58))]",
  agent: LOUEZ_PANEL,
  louez: LOUEZ_PANEL,
};

/**
 * A tile's single action written as a link, bold, with its arrow nudged on
 * hover: the panel already draws the eye, and "Nouvelle réservation" stays the
 * screen's one filled button. Given to a `Button variant="link"`.
 */
export const HOME_TILE_ACTION_CLASS =
  "text-primary-ink h-auto px-0 font-bold in-[.theme-lagon]:h-auto in-[.theme-lagon]:px-0 [&_svg]:transition-transform [&_svg]:duration-150 hover:[&_svg]:translate-x-0.5 motion-reduce:[&_svg]:transition-none";

/**
 * The mark of a Louez step on its blue panel: the step's icon on a white
 * square, lifted by a white edge like reeent's logo on its orange panel.
 */
export const HomeTileIconMark = ({
  icon: Icon,
}: {
  icon: ComponentType<{ className?: string }>;
}) => (
  <span className="text-primary-ink flex size-10 items-center justify-center rounded-[0.7rem] bg-white shadow-[0_4px_12px_-4px_oklch(0_0_0/35%)] ring-2 ring-white/75">
    <Icon className="size-5" />
  </span>
);

interface HomeOfferTileProps {
  tone: HomeOfferTone;
  /** The brand's mark, drawn large on the panel. */
  mark: ReactNode;
  title?: ReactNode;
  text: ReactNode;
  /** One action, written as a link under the text. */
  action?: ReactNode;
  /** The close button, in the corner. */
  dismiss?: ReactNode;
  /**
   * Title and text in full rather than cut at two lines: for a tile alone on
   * its row, whose sentence must be read whole (a phone gives it little width).
   */
  fullText?: boolean;
  /** What a step carries under its action (a secondary option, details). */
  children?: ReactNode;
  ref?: Ref<HTMLDivElement>;
  className?: string;
}

/**
 * An offer on the home — reeent, an AI assistant, a step of Louez's own — as
 * a tile the width of a card column: a solid panel in the brand's colours
 * carries its mark and draws the eye, the body stays calm (a title, a line, a
 * link). Two offers sit side by side, aligned on the cards below.
 */
export const HomeOfferTile = ({
  tone,
  mark,
  title,
  text,
  action,
  dismiss,
  fullText = false,
  children,
  ref,
  className,
}: HomeOfferTileProps) => (
  <div
    ref={ref}
    className={cn(
      "bg-card shadow-card animate-in fade-in slide-in-from-top-1 relative grid min-w-0 grid-cols-[4.5rem_minmax(0,1fr)] overflow-hidden rounded-2xl duration-300 motion-reduce:animate-none",
      className,
    )}
  >
    <div className={cn("flex items-center justify-center", PANEL[tone])}>{mark}</div>
    <div className="flex min-w-0 flex-col justify-center gap-0.5 py-3 ps-3.5 pe-9">
      {title && (
        <p className={cn("text-sm leading-snug font-bold", !fullText && "line-clamp-2")}>{title}</p>
      )}
      <p
        className={cn(
          "text-muted-foreground text-[0.8125rem] leading-snug",
          !fullText && "line-clamp-2",
        )}
      >
        {text}
      </p>
      {action && <div className="mt-1 flex flex-wrap items-center gap-2">{action}</div>}
      {children}
    </div>
    {dismiss && <div className="absolute end-2 top-2">{dismiss}</div>}
  </div>
);
