"use client";

import { type ComponentType, useId } from "react";

import type { GlassIconProps } from "@louez/ui/icons/glass";
import { cn } from "@louez/utils";

type GlassIcon = ComponentType<GlassIconProps & { uniqueId?: string }>;

interface GlassIllustrationProps {
  /** The subject of the screen, drawn large. */
  main: GlassIcon;
  /** Up to two companions placed around it, smaller. */
  companions?: readonly [] | readonly [GlassIcon] | readonly [GlassIcon, GlassIcon];
  /** `sm` for a list's empty page, `md` for the home, `lg` for a hero. */
  size?: "sm" | "md" | "lg";
  className?: string;
}

// The md composition at 72/104: the companions and the box keep their proportions.
const BOX_SIZES = {
  sm: "h-25 w-36",
  md: "h-36 w-52",
  lg: "h-44 w-64",
} as const;

/** The icons' sizes in pixels, for each box. */
const ICON_SIZES = {
  sm: { main: 72, companion: 28 },
  md: { main: 104, companion: 40 },
  lg: { main: 128, companion: 48 },
} as const;

/**
 * The Lagon illustration: Nucleo Glass icons composed at illustration size,
 * one subject and its companions, flat on the page (no halo: the art
 * direction keeps glows out of the interface).
 *
 * It does not move on its own — the composition settles in once with the page
 * and then stays still: a back-office screen is read for minutes, a looping
 * illustration only competes with the content.
 *
 * Every icon gets its own `uniqueId`: Nucleo Glass references gradients by id,
 * and the same icon already sits in the nav with the muted Ardoise tone — a
 * shared id would hand this one the nav's colours.
 */
export const GlassIllustration = ({
  main: Main,
  companions = [],
  size = "md",
  className,
}: GlassIllustrationProps) => {
  const id = useId();
  const iconSizes = ICON_SIZES[size];
  const [First, Second] = companions;

  return (
    <div aria-hidden className={cn("relative shrink-0", BOX_SIZES[size], className)}>
      <Main
        uniqueId={`${id}-main`}
        size={iconSizes.main}
        className="animate-enter absolute top-1 left-1/2 -translate-x-1/2"
      />
      {First && (
        <First
          uniqueId={`${id}-first`}
          size={iconSizes.companion}
          className="animate-enter absolute bottom-1 left-0 [animation-delay:80ms]"
        />
      )}
      {Second && (
        <Second
          uniqueId={`${id}-second`}
          size={iconSizes.companion}
          className="animate-enter absolute top-0 right-0 [animation-delay:120ms]"
        />
      )}
    </div>
  );
};
