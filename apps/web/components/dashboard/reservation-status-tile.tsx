import type { ComponentType, SVGProps } from "react";

import { IconTile } from "@louez/ui/components/icon-tile";
import {
  StatusCancelledLineIcon,
  StatusCompletedLineIcon,
  StatusConfirmedLineIcon,
  StatusDeclinedLineIcon,
  StatusOngoingLineIcon,
  StatusPendingLineIcon,
  StatusQuoteLineIcon,
  StatusRejectedLineIcon,
} from "@louez/ui/icons";
import { cn } from "@louez/utils";

import type { ReservationStatus } from "@/app/(dashboard)/dashboard/reservations/reservations-types";

/**
 * Each status's tile: a chip of the Ciel its status card wears on the
 * detail page (`StatusCover`), with a glyph of the rental's own moment, in
 * the navigation's line family (Nucleo UI Outline 18). A finished or
 * refused quote is Ardoise, the calm sky, so the list's colour stays with
 * the reservations still in play.
 */
const STATUS_TILE: Record<
  ReservationStatus,
  { sky: string; icon: ComponentType<SVGProps<SVGSVGElement>> }
> = {
  pending: { sky: "sky-ciel-ambre", icon: StatusPendingLineIcon },
  quote: { sky: "sky-ciel-violet", icon: StatusQuoteLineIcon },
  confirmed: { sky: "sky-ciel-jade", icon: StatusConfirmedLineIcon },
  ongoing: { sky: "sky-ciel-bleu", icon: StatusOngoingLineIcon },
  completed: { sky: "sky-ciel-ardoise", icon: StatusCompletedLineIcon },
  cancelled: { sky: "sky-ciel-grenat", icon: StatusCancelledLineIcon },
  rejected: { sky: "sky-ciel-grenat", icon: StatusRejectedLineIcon },
  declined: { sky: "sky-ciel-ardoise", icon: StatusDeclinedLineIcon },
};

/**
 * A reservation's status as the leading picture of its row: told at a
 * glance down a list, the badge beside the number still says it in words.
 * Just the ciel and the glyph, white under a light veil and a 1px drop so it
 * holds on the palest part of the sky. Decorative (`aria-hidden`), as every
 * `IconTile`.
 *
 * - default: a 40px tile, 8px corner, for a picture among others.
 * - `fill`: no size nor corner of its own. The list's card sets it inside
 *   its edge (full height, 2px in, a corner concentric with the card's), so
 *   the tile reads as set into the card while the text keeps its padding.
 */
export function ReservationStatusTile({
  status,
  fill = false,
  className,
}: {
  status: ReservationStatus;
  fill?: boolean;
  className?: string;
}) {
  const { sky, icon: Icon } = STATUS_TILE[status];
  return (
    <IconTile
      size={null}
      className={cn(
        "sky relative overflow-hidden text-white",
        !fill && "size-10 corner-m",
        "[--sky-veil:oklch(0.2_0.02_60/18%)] dark:[--sky-veil:oklch(0.16_0.01_75/28%)]",
        "[&_svg]:size-5 [&_svg]:drop-shadow-[0_1px_1px_oklch(0_0_0/30%)] [&_svg_[stroke-width]]:stroke-[1.75]",
        sky,
        className,
      )}
      data-status={status}
    >
      <Icon />
    </IconTile>
  );
}
