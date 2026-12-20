import type { ComponentProps } from "react";

import { PackagePlus } from "lucide-react";

import { cn } from "@louez/utils";

/**
 * The lines of a reservation's basket, at creation and when editing it: one
 * muted card per line, a gap between them.
 */
export const ReservationLineList = ({ className, ...props }: ComponentProps<"ul">) => (
  <ul className={cn("min-w-0 space-y-l", className)} {...props} />
);

/** One line of the basket: a product, or an item made to measure. */
export const ReservationLineCard = ({ className, ...props }: ComponentProps<"li">) => (
  <li className={cn("bg-muted min-w-0 corner-l p-l", className)} {...props} />
);

/**
 * The product photos' 4:3 tile, holding what a custom item is: one added by
 * hand, with no picture of its own.
 */
export const ReservationCustomItemTile = () => (
  <span
    aria-hidden
    className={cn(
      "flex aspect-4/3 h-10 shrink-0 items-center justify-center",
      "rounded-md",
      "bg-background text-muted-foreground",
    )}
  >
    <PackagePlus className="size-4" />
  </span>
);
