"use client";

import type { ReactNode, Ref } from "react";

import { cn } from "@louez/utils";

import type { LineIcon } from "@/components/dashboard/shared/empty-key";

/**
 * Whose offer it is, which picks the window's Lumière (globals.css,
 * Lumières). `louez`: a step of Louez's own (test reservation, first product,
 * "Se faire connaître", the plan offer), on the Aube. `agent`: an AI
 * assistant, on the Prisme. `reeent`: a payments offer, on the Braise (money
 * and offers). `waiting`: reeent while Stripe checks, a calm flat amber.
 */
export type HomeOfferTone = "reeent" | "waiting" | "agent" | "louez";

/**
 * The tile's light per tone: a horizon (a Lumière drawn wide, deep under the
 * words, its glow rising on the right; the same by night), or a flat colour
 * for reeent's wait.
 */
const LIGHT: Record<HomeOfferTone, string> = {
  louez: "sky sky-horizon sky-horizon-aube",
  agent: "sky sky-horizon sky-horizon-prisme",
  reeent: "sky sky-horizon sky-horizon-braise",
  waiting: "bg-[oklch(0.93_0.05_85)] dark:bg-[oklch(0.3_0.05_68)]",
};

/**
 * A tile's single action: an ink pill, the way a cover carries its one
 * button. It still arrives as a `Button variant="link"` (the callers keep
 * their markup); these utilities dress it as the `default` ink pill at the
 * `sm` height, its arrow nudged on hover.
 */
export const HOME_TILE_ACTION_CLASS =
  "text-primary-ink h-auto px-0 font-medium in-[.theme-lagon]:h-auto in-[.theme-lagon]:px-0 [&_svg]:transition-transform [&_svg]:duration-150 hover:[&_svg]:translate-x-0.5 motion-reduce:[&_svg]:transition-none";

/**
 * What the window shows, always on a white key floating on the Lumière (the
 * dialogs' tile): a Louez step's line icon in ink, or a brand's own mark
 * (the AI assistants, reeent).
 */
type HomeOfferPicture =
  | { icon: LineIcon; mark?: never }
  | { mark: ReactNode; icon?: never };

type HomeOfferTileProps = HomeOfferPicture & {
  tone: HomeOfferTone;
  title?: ReactNode;
  /**
   * The line under the title. Left out, the tile reads in one line (a title
   * and its link) and stands lower, so it does not look half empty.
   */
  text?: ReactNode;
  /** One action under the text, an Outremer link (`HOME_TILE_ACTION_CLASS`): the
   * home keeps one filled button per screen. */
  action?: ReactNode;
  /** The close button, in the window's corner. */
  dismiss?: ReactNode;
  /** What a step carries under its action (a secondary option, details). */
  children?: ReactNode;
  ref?: Ref<HTMLDivElement>;
  className?: string;
};

/* The white key: a half-pixel ring and a soft neutral lift, no tint. */
const KEY_CLASS =
  "bg-card flex items-center justify-center rounded-2xl shadow-[0_0_0_0.5px_oklch(0_0_0/14%),0_1px_2px_oklch(0_0_0/6%),0_10px_24px_-12px_oklch(0_0_0/28%)] dark:bg-popover dark:shadow-[0_0_0_0.5px_oklch(1_0_0/16%),0_10px_24px_-12px_oklch(0_0_0/60%)]";

const WindowPicture = ({ icon: Icon, mark }: HomeOfferPicture) => {
  if (Icon) {
    return (
      <span className={cn(KEY_CLASS, "size-18")}>
        <Icon size={32} strokeWidth={1.25} className="text-foreground" aria-hidden />
      </span>
    );
  }
  return (
    <span className={cn(KEY_CLASS, "p-2.5")}>
      <span className="block">{mark}</span>
    </span>
  );
};

/**
 * An offer or a next step on the home — a step of Louez's own, an AI
 * assistant, reeent — one at a time. From `sm`, the whole tile is its light:
 * the words sit in white on the deep side of the horizon, the white key
 * floats in its glow, the close pill in the corner. On a phone, the light is a band above the words, which read on
 * the white card.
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
      "bg-card shadow-card animate-in fade-in slide-in-from-top-1 relative isolate grid min-w-0 overflow-hidden rounded-2xl duration-300 motion-reduce:animate-none",
      tone !== "waiting" && "sky-words-scope",
      "grid-cols-1 sm:grid-cols-[minmax(0,1fr)_40%]",
      // Two lines of words want the taller tile; one line, a lower one.
      text ? "sm:min-h-44" : "sm:min-h-32",
      className,
    )}
  >
    {/* The light: a band on a phone (concentric with the tile, 16 − 8px),
        the tile's whole ground from `sm`, the key then floating in its
        colour, over the tile's right column (rendered once: a brand mark's
        SVG gradients would not paint from a hidden copy). */}
    <div
      className={cn(
        "relative isolate m-2 mb-0 flex min-h-28 items-center justify-center overflow-hidden rounded-[8px]",
        "sm:absolute sm:inset-0 sm:-z-10 sm:m-0 sm:justify-end sm:rounded-none sm:pe-[calc(20%-2.25rem)]",
        LIGHT[tone],
      )}
    >
      <WindowPicture {...picture} />
    </div>
    {/* From `sm` the words sit on the deep side of the horizon, in white
        (`sky-words`: 8:1 and more for the title, 5:1 and more at 78 %). */}
    <div
      className={cn(
        "flex min-w-0 flex-col justify-center gap-1.5 px-5 pt-3.5 pb-4 sm:py-7 sm:ps-8 sm:pe-4",
        tone !== "waiting" && "sky-words",
      )}
    >
      {title && (
        <p className="text-foreground text-lg leading-snug font-semibold tracking-[-0.01em] sm:text-xl">
          {title}
        </p>
      )}
      {text && (
        <p
          className={cn(
            "text-muted-foreground text-sm leading-relaxed",
            // The amber wait is light: ink at 80 % there, the grey falls short.
            tone === "waiting" && "sm:text-foreground/80",
          )}
        >
          {text}
        </p>
      )}
      {action && <div className="mt-1.5 flex flex-wrap items-center gap-2">{action}</div>}
      {children}
    </div>
    {/* The right column holds the words' width; the key lives in the light. */}
    <div aria-hidden className="hidden sm:block" />
    {dismiss && (
      <div className="bg-card dark:bg-popover absolute end-3 top-3 z-20 rounded-full shadow-[0_0_0_0.5px_oklch(0_0_0/12%)]">
        {dismiss}
      </div>
    )}
  </div>
);
