"use client";

import type { ComponentType, ReactNode, Ref } from "react";

import type { GlassIconProps } from "@louez/ui/icons/glass";
import { cn } from "@louez/utils";

/**
 * Whose offer it is, which picks the window's Lumière (globals.css,
 * Lumières). `louez`: a step of Louez's own (test reservation, first product,
 * "Se faire connaître", the plan offer), on the Aube. `agent`: an AI
 * assistant, on the Prisme. `reeent`: a payments offer, on the Braise (money
 * and offers). `waiting`: reeent while Stripe checks, a calm flat amber.
 */
export type HomeOfferTone = "reeent" | "waiting" | "agent" | "louez";

/** The window's surface per tone: a Lumière, or a flat colour. */
const WINDOW: Record<HomeOfferTone, string> = {
  louez: "sky sky-blue",
  agent: "sky sky-pink",
  reeent: "sky sky-green",
  waiting: "bg-[oklch(0.9_0.06_85)] dark:bg-[oklch(0.42_0.07_68)]",
};

/**
 * A tile's single action: an ink pill, the way a cover carries its one
 * button. It still arrives as a `Button variant="link"` (the callers keep
 * their markup); these utilities dress it as the `default` ink pill at the
 * `sm` height, its arrow nudged on hover.
 */
export const HOME_TILE_ACTION_CLASS =
  "bg-action text-action-foreground hover:bg-action-hover hover:no-underline active:bg-action h-8 px-3.5 data-[icon-end=true]:pe-3 in-[.theme-lagon]:h-8 in-[.theme-lagon]:px-3.5 in-[.theme-lagon]:data-[icon-end=true]:pe-3 [&_svg]:transition-transform [&_svg]:duration-150 hover:[&_svg]:translate-x-0.5 motion-reduce:[&_svg]:transition-none";

/**
 * What the window shows, always on a white key floating on the Lumière (the
 * dialogs' tile): a Louez step's Nucleo Glass icon, or a brand's own mark
 * (the AI assistants, reeent).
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
  /** One action under the text, dressed as an ink pill (`HOME_TILE_ACTION_CLASS`). */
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

const WindowPicture = ({ glass: Glass, mark }: HomeOfferPicture) => {
  if (Glass) {
    return (
      <span className={cn(KEY_CLASS, "size-18")}>
        <Glass size={40} aria-hidden />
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
      "bg-card shadow-card animate-in fade-in slide-in-from-top-1 relative grid min-w-0 overflow-hidden rounded-2xl p-2 duration-300 motion-reduce:animate-none",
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
    {/* The window: a cover, the Lumière at full strength (by night under
        `.sky`'s own dark veil), its corner concentric with the tile's 16px
        (16 − the 8px padding). Nothing but the white key and the close
        pill sits on it. */}
    <div
      className={cn(
        "relative isolate order-first flex min-h-28 items-center justify-center overflow-hidden rounded-[8px] sm:order-none",
        WINDOW[tone],
      )}
    >
      <WindowPicture {...picture} />
      {dismiss && (
        <div className="bg-card absolute end-1.5 top-1.5 z-20 rounded-full shadow-[0_0_0_0.5px_oklch(0_0_0/12%)] dark:bg-popover">
          {dismiss}
        </div>
      )}
    </div>
  </div>
);
