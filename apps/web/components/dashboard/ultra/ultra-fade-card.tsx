import type { ReactNode } from "react";

import { cn } from "@louez/utils";

import styles from "./ultra-look.module.css";

/**
 * A plan banner that turns into Ultra's night on its right: the words on the
 * page's own card, the right side fading, along a curved edge (an ellipse
 * anchored on the right), into Ultra's card of the plan page, its beam behind
 * the action. Where the night reaches the words (a narrow card, a long line),
 * they stay readable: drawn white in `difference` blending, they read in ink on
 * the card and in white on the night. Ultra's alone: the limit banners, whose
 * way out is always Ultra (Pro's upsells stay on the plain card).
 */
export const UltraFadeCard = ({
  leading,
  children,
  action,
  className,
}: {
  /** Shown as is, outside the blending (a mascot). */
  leading?: ReactNode;
  /** The words; write them in white (`text-white`, `bg-white`, `/opacity`). */
  children: ReactNode;
  /** On the night: a white button. */
  action: ReactNode;
  className?: string;
}) => (
  <div
    className={cn(
      "relative isolate flex flex-wrap items-center gap-x-xl gap-y-l overflow-hidden corner-l edge-s border-border bg-card py-l ps-xl pe-l",
      className,
    )}
  >
    <div
      aria-hidden
      className={cn(
        "absolute inset-y-0 end-0 -z-10 isolate w-[min(70%,44rem)]",
        "[mask-image:radial-gradient(ellipse_100%_190%_at_100%_50%,#000_38%,rgb(0_0_0/0.82)_50%,rgb(0_0_0/0.5)_62%,rgb(0_0_0/0.2)_74%,rgb(0_0_0/0.05)_84%,transparent_94%)]",
        styles.prisme,
        styles.grain,
      )}
    />
    {leading}
    <div className="min-w-0 flex-1 text-white mix-blend-difference">{children}</div>
    {action}
  </div>
);
