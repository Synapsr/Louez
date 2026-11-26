"use client";

import { useTranslations } from "next-intl";

import { cn } from "@louez/utils";

import { AiOrbMark } from "@/components/dashboard/ai-mascot/ai-mascot";

import styles from "./perks.module.css";

/** The wave's bars, low and high in turn, like a voice. */
const BAR_HEIGHTS = [
  "h-[40%]",
  "h-[65%]",
  "h-full",
  "h-[50%]",
  "h-[80%]",
  "h-[35%]",
  "h-[90%]",
  "h-[60%]",
  "h-full",
  "h-[45%]",
  "h-[70%]",
  "h-[30%]",
] as const;

/**
 * A call in progress, in miniature: the pink night sky, the AI's still orb
 * (no WebGL), a voice's wave and "Appel vocal". A picture, hidden from
 * assistive tech. The sky drifts and the wave moves only without
 * `prefers-reduced-motion`. The sky and its veil are the same in both themes:
 * the white ink is measured on them, not on the card.
 */
export const VoiceMiniature = () => {
  const t = useTranslations("dashboard.aiCredits");

  return (
    <div
      aria-hidden
      className="relative isolate grid aspect-4/3 place-items-center overflow-hidden rounded-xl bg-[oklch(0.17_0.05_290)] select-none"
    >
      <span className="pointer-events-none absolute inset-y-0 -inset-x-[12%] -z-20 bg-[url(/images/sky/pink-night.webp)] bg-cover bg-center motion-safe:animate-[sky-drift_80s_ease-in-out_infinite_alternate]" />
      <span className="pointer-events-none absolute inset-0 -z-10 bg-linear-to-b from-[oklch(0.17_0.05_290/40%)] to-[oklch(0.17_0.05_290/70%)]" />

      <div className="flex flex-col items-center gap-3 text-white">
        {/* The mark is 12 px in a 28 px slot: grown here, fully opaque. */}
        <AiOrbMark className="size-14! [&>span]:size-12! [&>span]:opacity-100! [&>span]:shadow-[inset_0_-6px_12px_oklch(0.15_0.08_280/45%),0_0_24px_oklch(0.78_0.15_345/50%)]!" />
        <span className="flex h-6 items-center gap-[3px]">
          {BAR_HEIGHTS.map((height, index) => (
            <span
              // Static list: the index is the bar.
              key={index}
              className={cn(styles.bar, "w-[3px] rounded-full bg-[oklch(0.9_0.06_345)]", height)}
            />
          ))}
        </span>
        <span className="text-xs leading-none font-semibold">{t("page.usageVoiceCall")}</span>
      </div>
    </div>
  );
};
