"use client";

import { useState } from "react";

import { useLocale } from "next-intl";

import { cn } from "@louez/utils";

import { formatCredits } from "@/components/dashboard/ai-credits/util.ai-credits";
import type {
  AiCreditsSpendPart,
  AiCreditsSpendUse,
} from "@/components/dashboard/ai-credits/util.ai-credits-recap";

/**
 * One fixed hue per use, a use keeps its color whatever the others spend:
 * Outremer, ink and ember — the brand's three tones, told apart by hue and by
 * lightness (colour-vision safe), each 3:1 or more against the well in both
 * themes. Local to this gauge, not theme tokens.
 */
const USE_PALETTE =
  "[--use-conversations:var(--outremer-600)] [--use-voice:var(--pierre-800)] [--use-photos:#d9531e] dark:[--use-conversations:var(--outremer-400)] dark:[--use-voice:#d3d0cd] dark:[--use-photos:#f07a45]";

const USE_FILL: Record<AiCreditsSpendUse, string> = {
  conversations: "bg-(--use-conversations)",
  voice: "bg-(--use-voice)",
  photos: "bg-(--use-photos)",
};

export interface AiCreditsSpendBarPart extends AiCreditsSpendPart {
  /** The use's name, as the legend shows it. */
  label: string;
}

/**
 * Where this month's credits went, like a storage gauge: one 12px bar split
 * by use (3px apart, rounded ends) and an inline legend naming each use with
 * the credits it spent, so every figure reads without hovering. Hovering a
 * part or its legend brings that use forward. The legend is what assistive
 * technologies read; the bar repeats it.
 */
export const AiCreditsSpendBar = ({
  parts,
  label,
}: {
  parts: AiCreditsSpendBarPart[];
  /** The legend's accessible name. */
  label: string;
}) => {
  const locale = useLocale();
  const [active, setActive] = useState<AiCreditsSpendUse | null>(null);

  const dimmed = (use: AiCreditsSpendUse) => active !== null && active !== use;
  const hover = (use: AiCreditsSpendUse) => ({
    onPointerEnter: () => setActive(use),
    onPointerLeave: () => setActive(null),
  });

  return (
    <div className={cn("space-y-3", USE_PALETTE)}>
      <div aria-hidden className="flex h-3 gap-[3px] overflow-hidden rounded-full">
        {parts.map((part) => (
          <span
            key={part.use}
            {...hover(part.use)}
            style={{ flexGrow: part.credits, flexBasis: 0 }}
            className={cn(
              "min-w-1 rounded-[3px] transition-opacity duration-150 motion-reduce:transition-none",
              USE_FILL[part.use],
              dimmed(part.use) && "opacity-35",
            )}
          />
        ))}
      </div>

      <ul aria-label={label} className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
        {parts.map((part) => (
          <li
            key={part.use}
            {...hover(part.use)}
            className={cn(
              "flex items-center gap-2 transition-opacity duration-150 motion-reduce:transition-none",
              dimmed(part.use) && "opacity-50",
            )}
          >
            <span
              aria-hidden
              className={cn("size-2.5 shrink-0 rounded-[3px]", USE_FILL[part.use])}
            />
            <span className="text-muted-foreground">{part.label}</span>
            <span className="text-foreground font-semibold tabular-nums">
              {formatCredits(part.credits, locale)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
};
