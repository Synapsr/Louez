"use client";

import { Tooltip, TooltipContent, TooltipTrigger } from "@louez/ui";

import { ProductThumbs } from "@/components/dashboard/home/product-thumbs";

import { ReservationItemsTooltipList } from "./reservation-items-tooltip-list";
import type { ReservationItem } from "./reservations-types";

/**
 * What a row rents: the photos and the first item, the others counted, every
 * item in full on hover.
 */
export const ReservationTableItems = ({ items }: { items: ReservationItem[] }) => {
  const [first] = items;
  if (!first) return null;

  return (
    <Tooltip>
      <TooltipTrigger render={<span className="flex cursor-help items-center gap-l" />}>
        <ProductThumbs items={items} size="lg" />
        {/* A long name stops at 6rem (10rem on a wide screen), so the
            column never pushes the table out of the page. */}
        <span className="flex min-w-0 items-baseline text-muted-foreground">
          <span className="max-w-24 truncate 2xl:max-w-40">
            {first.quantity > 1 && (
              <span className="font-medium text-foreground">{first.quantity}× </span>
            )}
            {first.productSnapshot.name}
          </span>
          {items.length > 1 && (
            <span className="ml-xs shrink-0 text-body-s text-muted-foreground/85">
              +{items.length - 1}
            </span>
          )}
        </span>
      </TooltipTrigger>
      <TooltipContent side="bottom" className="max-w-[300px]">
        <ReservationItemsTooltipList items={items} />
      </TooltipContent>
    </Tooltip>
  );
};
