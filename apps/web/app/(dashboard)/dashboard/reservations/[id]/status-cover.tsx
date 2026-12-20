import type { ReactNode } from "react";

import { IconTile } from "@louez/ui/components/icon-tile";
import { cn } from "@louez/utils";

/**
 * Each status's Ciel (DA.md, « Carte d'état d'une réservation »): pending
 * Ambre, a payment or a rental under way Bleu, confirmed Jade, completed
 * Lagon, cancelled or rejected Grenat, quote Violet, declined quote Ardoise.
 */
const STATUS_CIEL: Record<string, string> = {
  pending: "sky-ciel-ambre",
  payment: "sky-ciel-bleu",
  confirmed: "sky-ciel-jade",
  ongoing: "sky-ciel-bleu",
  completed: "sky-ciel-lagon",
  cancelled: "sky-ciel-grenat",
  rejected: "sky-ciel-grenat",
  quote: "sky-ciel-violet",
  declined: "sky-ciel-ardoise",
};

/**
 * The counter's cover: an 8 px-cornered band of the status's Ciel along the
 * top of the card, the status icon on a white key straddling its lower edge.
 * No text on the sky. First in a card with 16 px corners: the band sits 12 px
 * in, concentric (16 − 12 ≥ corner-s). `data-status-cover` names the status (a
 * payment being processed reads `payment`).
 */
export const StatusCover = ({
  status,
  icon,
  className,
}: {
  status: string;
  icon: ReactNode;
  className?: string;
}) => (
  <div aria-hidden className={cn("relative m-m mb-zero h-16 shrink-0", className)}>
    <span
      data-status-cover={status}
      className={cn(
        "sky absolute inset-0 overflow-hidden corner-m",
        STATUS_CIEL[status] ?? STATUS_CIEL.pending,
      )}
    />
    <IconTile size="xl" variant="key" className="absolute start-2 -bottom-6 sm:start-4">
      {icon}
    </IconTile>
  </div>
);
