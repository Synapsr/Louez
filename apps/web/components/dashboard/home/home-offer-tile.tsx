"use client";

import type { CSSProperties, ComponentType, ReactNode, Ref } from "react";

import type { GlassIconProps } from "@louez/ui/icons/glass";
import { cn } from "@louez/utils";

/**
 * Whose offer it is, which paints the tile's window. `louez`: a step of
 * Louez's own (test reservation, first product, "Se faire connaître", the
 * plan offer), on the blue sky. `agent`: an AI assistant, on the pink sky.
 * `reeent`: the pink sky warmed toward reeent's peach. `waiting`: reeent while
 * Stripe checks, a calm flat amber.
 */
export type HomeOfferTone = "reeent" | "waiting" | "agent" | "louez";

/** The window's surface per tone: a louez.io sky, or a flat colour. */
const WINDOW: Record<HomeOfferTone, string> = {
  louez: "sky sky-blue",
  agent: "sky sky-pink",
  // The pink sky warmed toward peach, calm.
  reeent: "sky sky-pink before:[filter:sepia(0.18)_hue-rotate(22deg)_saturate(1.15)]",
  waiting: "bg-[oklch(0.9_0.06_85)] dark:bg-[oklch(0.42_0.07_68)]",
};

const IS_SKY: Record<HomeOfferTone, boolean> = {
  louez: true,
  agent: true,
  reeent: true,
  waiting: false,
};

/**
 * The sky under a veil of its own: 14% white by day, the night blue at 70% in
 * dark mode (lighter than `.sky`'s 80%, the window carries no text).
 */
const SKY_STYLE = { "--sky-veil": "var(--window-veil)" } as CSSProperties;

/**
 * A tile's single action written as a link, bold, with its arrow nudged on
 * hover: the window already draws the eye, and "Nouvelle réservation" stays the
 * screen's one filled button. Given to a `Button variant="link"`.
 */
export const HOME_TILE_ACTION_CLASS =
  "text-primary-ink h-auto px-0 font-bold in-[.theme-lagon]:h-auto in-[.theme-lagon]:px-0 [&_svg]:transition-transform [&_svg]:duration-150 hover:[&_svg]:translate-x-0.5 motion-reduce:[&_svg]:transition-none";

/**
 * What the window shows: a Louez step's Nucleo Glass icon, drawn on the sky,
 * or a brand's own mark (the AI assistants, reeent), set on a plate.
 */
type HomeOfferPicture =
  | { glass: ComponentType<GlassIconProps>; mark?: never }
  | { mark: ReactNode; glass?: never };

type HomeOfferTileProps = HomeOfferPicture & {
  tone: HomeOfferTone;
  title?: ReactNode;
  /**
   * The line under the title. Left out, the tile reads in one line (a title
   * and its link) and stands lower, so it does not look half empty.
   */
  text?: ReactNode;
  /** One action, written as a link under the text. */
  action?: ReactNode;
  /** The close button, in the window's corner. */
  dismiss?: ReactNode;
  /** What a step carries under its action (a secondary option, details). */
  children?: ReactNode;
  ref?: Ref<HTMLDivElement>;
  className?: string;
};

const WindowPicture = ({
  tone,
  glass: Glass,
  mark,
}: HomeOfferPicture & { tone: HomeOfferTone }) => {
  if (Glass) {
    return (
      <Glass
        size={64}
        aria-hidden
        className="drop-shadow-[0_6px_10px_rgb(25_40_90/0.16)] dark:drop-shadow-[0_6px_12px_rgb(0_0_0/0.35)]"
      />
    );
  }
  if (tone === "agent") {
    // The assistants' marks, a size up, on frosted glass.
    return (
      <span className="rounded-2xl bg-white/70 p-2.5 shadow-[0_6px_14px_-6px_rgb(25_40_90/0.25)] ring-1 ring-white/80 backdrop-blur-md dark:bg-white/10 dark:ring-white/15">
        <span className="block scale-110">{mark}</span>
      </span>
    );
  }
  // reeent's logo on a white plate.
  return (
    <span className="bg-photo-ground rounded-[16px] p-2 shadow-[0_6px_14px_-6px_rgb(90_40_20/0.3)] dark:shadow-[0_6px_14px_-6px_rgb(0_0_0/0.45)]">
      <span className="block">{mark}</span>
    </span>
  );
};

/**
 * An offer or a next step on the home — a step of Louez's own, an AI
 * assistant, reeent — one at a time: the words on the card (a title, a line,
 * a link; or a title and its link alone), its picture in a framed window
 * beside them (above them on a phone), the close button in the window's corner.
 */
export const HomeOfferTile = ({
  tone,
  title,
  text,
  action,
  dismiss,
  children,
  ref,
  className,
  ...picture
}: HomeOfferTileProps) => (
  <div
    ref={ref}
    className={cn(
      "bg-card border-border/70 shadow-card animate-in fade-in slide-in-from-top-1 relative grid min-w-0 overflow-hidden rounded-2xl border p-2 duration-300 motion-reduce:animate-none",
      "grid-cols-1 gap-1 sm:grid-cols-[minmax(0,1fr)_30%] sm:gap-2",
      // Two lines of words want the taller tile; one line, a lower one.
      text ? "sm:min-h-38" : "sm:min-h-28",
      className,
    )}
  >
    <div className="flex min-w-0 flex-col justify-center gap-1.5 px-3.5 pt-3 pb-3.5 sm:px-5 sm:py-5">
      {title && (
        <p className="text-foreground text-lg leading-snug font-semibold tracking-[-0.01em]">
          {title}
        </p>
      )}
      {text && <p className="text-muted-foreground text-sm leading-relaxed">{text}</p>}
      {action && <div className="mt-1.5 flex flex-wrap items-center gap-2">{action}</div>}
      {children}
    </div>
    <div
      className={cn(
        "relative isolate order-first flex min-h-28 items-center justify-center overflow-hidden rounded-[14px] sm:order-none",
        "[--window-veil:oklch(1_0_0/14%)] dark:[--window-veil:oklch(0.19_0.08_268/70%)]",
        WINDOW[tone],
      )}
      style={IS_SKY[tone] ? SKY_STYLE : undefined}
    >
      {/* The window's own edge: a 1px inner hairline of white. */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 z-10 rounded-[14px] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.4)] dark:shadow-[inset_0_0_0_1px_rgb(255_255_255/0.12)]"
      />
      <WindowPicture tone={tone} {...picture} />
      {dismiss && (
        <div className="absolute end-1.5 top-1.5 z-20 rounded-full bg-white/85 shadow-[0_1px_2px_rgb(25_40_90/0.08)] backdrop-blur-sm dark:bg-black/30">
          {dismiss}
        </div>
      )}
    </div>
  </div>
);
