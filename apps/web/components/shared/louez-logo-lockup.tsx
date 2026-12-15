import type { ComponentProps } from "react";

import { LogoIcon } from "@louez/ui";
import { cn } from "@louez/utils";

/**
 * « Louez » in Geist SemiBold, outlined: the wordmark of louez.io's lockup,
 * baseline at y = 85.5.
 */
const LOUEZ_WORDMARK_PATH =
  "M190.90 85.50L144.20 85.50L144.20 14.50L157.20 14.50L157.20 81.50L150.10 74.20L190.90 74.20L190.90 85.50M217.80 86.70Q209.90 86.70 203.95 83.25Q198 79.80 194.75 73.50Q191.50 67.20 191.50 58.80Q191.50 50.30 194.75 44.05Q198 37.80 203.95 34.35Q209.90 30.90 217.80 30.90Q225.70 30.90 231.60 34.35Q237.50 37.80 240.75 44.05Q244 50.30 244 58.80Q244 67.20 240.75 73.50Q237.50 79.80 231.60 83.25Q225.70 86.70 217.80 86.70M217.80 76.30Q224 76.30 227.35 71.70Q230.70 67.10 230.70 58.80Q230.70 50.60 227.35 45.95Q224 41.30 217.80 41.30Q211.60 41.30 208.20 45.95Q204.80 50.60 204.80 58.80Q204.80 67.10 208.20 71.70Q211.60 76.30 217.80 76.30M267.50 86.70Q259.40 86.70 254.65 81.35Q249.90 76 249.90 66.50L249.90 32.10L262.70 32.10L262.70 63.30Q262.70 70 264.95 73.15Q267.20 76.30 271.80 76.30Q277 76.30 279.85 72.85Q282.70 69.40 282.70 62.80L282.70 32.10L295.50 32.10L295.50 85.50L283.80 85.50L283.50 70.80L285.10 71.30Q283.90 78.90 279.40 82.80Q274.90 86.70 267.50 86.70M327.70 86.70Q319.70 86.70 313.80 83.25Q307.90 79.80 304.70 73.50Q301.50 67.20 301.50 58.80Q301.50 50.40 304.70 44.15Q307.90 37.90 313.75 34.40Q319.60 30.90 327.40 30.90Q335 30.90 340.75 34.30Q346.50 37.70 349.60 44.10Q352.70 50.50 352.70 59.50L352.70 62.40L314.80 62.40Q315.20 69.40 318.65 72.95Q322.10 76.50 327.80 76.50Q332.10 76.50 334.95 74.55Q337.80 72.60 338.90 69.10L352 69.90Q349.80 77.70 343.35 82.20Q336.90 86.70 327.70 86.70M314.80 53.80L339.50 53.80Q339.10 47.30 335.80 44.15Q332.50 41 327.40 41Q322.30 41 318.95 44.30Q315.60 47.60 314.80 53.80M402.10 85.50L355.40 85.50L355.40 74.90L386.30 42L356.60 42L356.60 32.10L401.40 32.10L401.40 42.70L370.20 75.60L402.10 75.60";

type LouezLogoLockupProps = Omit<ComponentProps<"svg">, "children" | "viewBox">;

/**
 * Louez's lockup as louez.io shows it: the app's `LogoIcon`, then the outlined
 * wordmark, placed as the website places them. Brand colours, for light grounds. The
 * x-height is 53.4 of the 72.2 units of height, and the baseline 1.2 units above the
 * bottom.
 */
export const LouezLogoLockup = ({
  className,
  "aria-label": ariaLabel = "Louez",
  ...props
}: LouezLogoLockupProps) => (
  <svg
    viewBox="0 14.5 369.75 72.2"
    role="img"
    aria-label={ariaLabel}
    focusable="false"
    className={cn("overflow-visible", className)}
    {...props}
  >
    {/* `LogoIcon`'s 154-unit box, scaled so the symbol spans 0–73.85 × 15–85 like the site's. */}
    <g transform="translate(0 13.075)">
      <LogoIcon size={74.12} />
    </g>
    <path d={LOUEZ_WORDMARK_PATH} fill="#1D1D1F" transform="translate(-32.35 0)" />
  </svg>
);
