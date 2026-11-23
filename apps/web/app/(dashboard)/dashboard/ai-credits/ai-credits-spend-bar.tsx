"use client";

import { useState } from "react";

import { useFormatter, useTranslations } from "next-intl";

import { cn } from "@louez/utils";

import type {
  AiCreditsSpendPart,
  AiCreditsSpendUse,
} from "@/components/dashboard/ai-credits/util.ai-credits-recap";

/**
 * One fixed hue per use (categorical slots 1-3 of the validated data-viz
 * palette, stepped for each theme): a use keeps its color whatever the others
 * spend. White ink inside each fill, in both themes.
 */
const USE_FILL: Record<AiCreditsSpendUse, string> = {
  conversations: "bg-[#2a78d6] dark:bg-[#3987e5]",
  voice: "bg-[#eb6834] dark:bg-[#d95926]",
  photos: "bg-[#1baf7a] dark:bg-[#199e70]",
};

/** Under this share, a block is too narrow to print its percentage. */
const MIN_LABELLED_SHARE = 12;

export interface AiCreditsSpendBarPart extends AiCreditsSpendPart {
  /** The use's name, as the legend shows it ("Conversations · 5"). */
  label: string;
  /** A second line under the legend row (the call time), if any. */
  note?: string;
}

/**
 * Where this month's credits went: one tall segmented bar (each use its own
 * block, its share printed where it fits) and its legend, which names each use
 * with what it spent: every figure is readable without hovering. Hovering a
 * block or a legend row brings that use forward. A single use fills the bar.
 */
export const AiCreditsSpendBar = ({
  parts,
  label,
}: {
  parts: AiCreditsSpendBarPart[];
  /** The bar's accessible name. */
  label: string;
}) => {
  const t = useTranslations("dashboard.aiCredits");
  const format = useFormatter();
  const [active, setActive] = useState<AiCreditsSpendUse | null>(null);

  const percent = (share: number) => format.number(share / 100, { style: "percent" });
  const dimmed = (use: AiCreditsSpendUse) => active !== null && active !== use;
  const hover = (use: AiCreditsSpendUse) => ({
    onPointerEnter: () => setActive(use),
    onPointerLeave: () => setActive(null),
  });

  return (
    <div className="space-y-3">
      <div
        role="img"
        aria-label={[label, ...parts.map((part) => `${part.label} ${percent(part.share)}`)].join(", ")}
        className="flex h-7 gap-0.5"
      >
        {parts.map((part) => (
          <div
            key={part.use}
            {...hover(part.use)}
            style={{ flexGrow: part.credits, flexBasis: 0 }}
            className={cn(
              "flex min-w-1 items-center overflow-visible rounded px-2 text-xs font-semibold text-white transition-opacity duration-150 motion-reduce:transition-none",
              USE_FILL[part.use],
              dimmed(part.use) && "opacity-35",
            )}
          >
            {part.share >= MIN_LABELLED_SHARE && <span aria-hidden>{percent(part.share)}</span>}
          </div>
        ))}
      </div>

      <ul className="divide-border/70 divide-y">
        {parts.map((part) => (
          <li
            key={part.use}
            {...hover(part.use)}
            className={cn(
              "flex items-start gap-2.5 py-2 text-sm transition-opacity duration-150 first:pt-0 last:pb-0 motion-reduce:transition-none",
              dimmed(part.use) && "opacity-50",
            )}
          >
            <span
              aria-hidden
              className={cn("mt-1 size-2.5 shrink-0 rounded-[3px]", USE_FILL[part.use])}
            />
            <div className="min-w-0 flex-1">
              <p className="leading-snug">{part.label}</p>
              {part.note && <p className="text-muted-foreground text-xs">{part.note}</p>}
            </div>
            <p className="text-muted-foreground shrink-0 tabular-nums">
              {t.rich("page.balanceValue", {
                count: Math.round(part.credits * 10) / 10,
                value: (chunks) => <span className="text-foreground font-semibold">{chunks}</span>,
              })}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
};
