import { cn } from "@louez/utils";

import { REEENT_R_PATHS } from "./reeent-logo.constants";

/**
 * reeent's r alone, in Lueur, centred in a 100 × 100 box: reeent's icon (on white, as
 * in an icon tile, never on an orange square) and the large r behind its offers.
 * Decorative; for the logo, use `ReeentLogo`.
 */
export const ReeentSymbol = ({ className }: { className?: string }) => (
  <svg
    viewBox="0 0 100 100"
    aria-hidden="true"
    focusable="false"
    className={cn("fill-lueur-500", className)}
  >
    <g transform="translate(-56.74 -59.7) scale(0.154598)">
      {REEENT_R_PATHS.map((d) => (
        <path key={d} d={d} />
      ))}
    </g>
  </svg>
);
