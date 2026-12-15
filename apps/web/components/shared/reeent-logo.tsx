import type { ComponentProps } from "react";

import { cn } from "@louez/utils";

import { REEENT_LETTER_PATHS, REEENT_R_PATHS, REEENT_R_TRANSFORM } from "./reeent-logo.constants";

type ReeentLogoProps = Omit<ComponentProps<"svg">, "children" | "viewBox">;

/**
 * reeent's logo: the r in Lueur, the letters in `currentColor` (ink on light grounds,
 * white on a photo). Only the r is coloured, and the name is never typed in a font
 * instead. Size it with a height and a width at the 570.6 × 130 ratio: the x-height is
 * 100 of the 130 units, and the baseline sits 6 units above the bottom, so
 * `vertical-align: -6/130 of the height` sets it on the baseline of the text around it.
 */
export const ReeentLogo = ({
  className,
  "aria-label": ariaLabel = "reeent",
  ...props
}: ReeentLogoProps) => (
  <svg
    viewBox="-3 -124 570.6 130"
    role="img"
    aria-label={ariaLabel}
    focusable="false"
    className={cn("overflow-visible", className)}
    {...props}
  >
    <g className="fill-lueur-500" transform={REEENT_R_TRANSFORM}>
      {REEENT_R_PATHS.map((d) => (
        <path key={d} d={d} />
      ))}
    </g>
    <g fill="currentColor">
      {REEENT_LETTER_PATHS.map((d) => (
        <path key={d} d={d} />
      ))}
    </g>
  </svg>
);
