import type { ReactNode } from "react";

import { cn } from "@louez/utils";

/**
 * The tones of a home row's tile. Blue is something to do, green something
 * done, grey something to read, orange something started and not finished
 * yet (its ring says how far); `photo` holds the gear's photos as they are.
 */
const TILE_TONE = {
  primary: "[--tile-tone:var(--primary)] bg-primary/9 text-primary-ink dark:bg-primary/16",
  success: "[--tile-tone:var(--success)] bg-success/9 text-success dark:bg-success/16",
  muted:
    "[--tile-tone:var(--muted-foreground)] bg-muted-foreground/9 text-muted-foreground dark:bg-muted-foreground/16",
  unfinished:
    "[--tile-tone:var(--color-orange-500)] bg-orange-500/9 text-orange-500 dark:[--tile-tone:var(--color-orange-400)] dark:bg-orange-400/16 dark:text-orange-400",
  photo: "bg-card shadow-none!",
} as const;

export type HomeRowTileTone = keyof typeof TILE_TONE;

/**
 * The 40px tile that leads a home row which is not a reservation: the same
 * size as the product photos of the requests, so every row of a card starts
 * on one edge. A tone wash with a hairline of its tone, like the dialogs' tile
 * off the sky.
 */
export const HomeRowTile = ({
  tone,
  className,
  children,
}: {
  tone: HomeRowTileTone;
  className?: string;
  children: ReactNode;
}) => (
  <span
    aria-hidden
    className={cn(
      "flex size-10 shrink-0 items-center justify-center rounded-xl text-[15px] font-bold tabular-nums",
      "shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--tile-tone)_16%,transparent)]",
      TILE_TONE[tone],
      className,
    )}
  >
    {children}
  </span>
);
