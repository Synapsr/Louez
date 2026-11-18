import type { ReactNode } from "react";

import { Check, CircleAlert, Clock } from "lucide-react";

import { cn } from "@louez/utils";

/**
 * - `info`: started, the next move is the merchant's.
 * - `wait`: in the partner's hands, nothing to do.
 * - `alert`: blocked, the merchant must act.
 * - `ok`: done, with one last step at most.
 */
export type FeatureBannerTone = "info" | "wait" | "alert" | "ok";

const TONES: Record<FeatureBannerTone, { ground: string; icon: string }> = {
  info: { ground: "bg-accent", icon: "bg-primary text-primary-foreground rounded-[11px]" },
  wait: {
    ground: "bg-badge-warning-background",
    icon: "bg-card/70 text-badge-warning-foreground rounded-[11px]",
  },
  alert: {
    ground: "bg-destructive/8 dark:bg-destructive/14",
    icon: "bg-destructive/14 text-destructive rounded-[11px]",
  },
  ok: { ground: "bg-success/12 dark:bg-success/16", icon: "bg-success text-white rounded-full" },
};

const ICONS: Record<FeatureBannerTone, ReactNode> = {
  info: <Clock className="size-[18px]" strokeWidth={2.4} />,
  wait: <Clock className="size-[18px]" strokeWidth={2.4} />,
  alert: <CircleAlert className="size-[18px]" strokeWidth={2.4} />,
  ok: <Check className="size-5" strokeWidth={3} />,
};

interface FeatureBannerProps {
  tone: FeatureBannerTone;
  title: ReactNode;
  description?: ReactNode;
  /** One or two buttons: on the right of a wide card, full width under the text of a narrow one. */
  actions?: ReactNode;
  className?: string;
}

/**
 * Where the merchant stands in a feature's setup, as a rounded block of its
 * own: on top of a `FeatureIntro`, or above a page.
 * Its layout follows the width of the nearest `@container/feature`.
 */
export const FeatureBanner = ({
  tone,
  title,
  description,
  actions,
  className,
}: FeatureBannerProps) => (
  <div
    className={cn(
      "grid min-w-0 grid-cols-[36px_minmax(0,1fr)] items-start gap-x-3.5 gap-y-1 rounded-2xl px-4 py-4",
      "@min-[40rem]/feature:grid-cols-[40px_minmax(0,1fr)_auto] @min-[40rem]/feature:items-center @min-[40rem]/feature:px-5 @min-[40rem]/feature:py-[18px]",
      TONES[tone].ground,
      className,
    )}
  >
    <span
      aria-hidden="true"
      className={cn(
        "row-span-2 grid size-9 place-items-center @min-[40rem]/feature:size-10",
        TONES[tone].icon,
      )}
    >
      {ICONS[tone]}
    </span>
    <p className="col-start-2 min-w-0 self-center text-[15px] leading-snug font-extrabold">
      {title}
    </p>
    {description && <p className="col-start-2 min-w-0 text-[13.5px]">{description}</p>}
    {actions && (
      <div
        className={cn(
          "col-start-2 mt-2 flex flex-wrap gap-2 *:flex-1",
          "@min-[40rem]/feature:col-start-3 @min-[40rem]/feature:row-span-2 @min-[40rem]/feature:row-start-1 @min-[40rem]/feature:mt-0 @min-[40rem]/feature:justify-end @min-[40rem]/feature:*:flex-none",
        )}
      >
        {actions}
      </div>
    )}
  </div>
);
