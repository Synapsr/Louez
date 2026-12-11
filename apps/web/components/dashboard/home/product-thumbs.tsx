"use client";

import { cn } from "@louez/utils";

import { ProductPhoto } from "./product-photo";

import type { HomeReservation } from "./home-types";

/** Enough to recognise the order; the names say the rest. */
const MAX_THUMBS = 3;

/**
 * `sm` for the home's agenda, a line among many; `lg` for the reservations
 * list and table, where the photo is what tells one row from the next.
 */
const SIZES = {
  sm: { tile: "h-7 w-auto rounded-md", overlap: "-ms-2.5", sizes: "38px" },
  lg: { tile: "h-10 w-auto rounded-lg", overlap: "-ms-3.5", sizes: "54px" },
} as const;

interface ProductThumbsProps {
  items: HomeReservation["items"];
  size?: keyof typeof SIZES;
  /** The ring that parts the photos: the colour of the ground they sit on. */
  ringClassName?: string;
  className?: string;
}

/**
 * The photos of what a reservation takes, overlapping like a small stack —
 * what the owner will hand over or get back, recognised before it is read.
 */
export const ProductThumbs = ({
  items,
  size = "sm",
  ringClassName = "ring-card",
  className,
}: ProductThumbsProps) => {
  const shown = items.slice(0, MAX_THUMBS);
  if (shown.length === 0) return null;
  const { tile, overlap, sizes } = SIZES[size];

  return (
    <span aria-hidden className={cn("flex shrink-0", className)}>
      {shown.map((item, index) => (
        <ProductPhoto
          key={item.id}
          src={item.product?.images?.[0]}
          sizes={sizes}
          className={cn(tile, "ring-2", ringClassName, index > 0 && overlap)}
        />
      ))}
    </span>
  );
};
