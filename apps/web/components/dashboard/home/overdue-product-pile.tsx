"use client";

import { cn } from "@louez/utils";

import { ProductPhoto } from "./product-photo";

import type { OverdueHomeReservation } from "./home-types";

/** A small pile reads as "several things"; more would only blur it. */
const PILE_MAX = 3;

/**
 * Each photo set slightly askew, the top one straight, like a stack on the
 * counter. When the row is hovered or focused, the side photos fan out a
 * little more (not under reduced motion).
 */
const PILE_TILTS = [
  "-rotate-8 -translate-x-1 motion-safe:group-hover:-rotate-14 motion-safe:group-hover:-translate-x-2 motion-safe:group-focus-visible:-rotate-14 motion-safe:group-focus-visible:-translate-x-2",
  "rotate-6 translate-x-1 motion-safe:group-hover:rotate-11 motion-safe:group-hover:translate-x-2 motion-safe:group-focus-visible:rotate-11 motion-safe:group-focus-visible:translate-x-2",
  "rotate-0",
];

interface OverdueProductPileProps {
  rows: OverdueHomeReservation[];
}

/**
 * The gear behind what is left to settle, as a few product photos piled on
 * one another: the owner recognises what is out before reading a word.
 * Photos come first; products without one only fill the pile when needed.
 */
export const OverdueProductPile = ({ rows }: OverdueProductPileProps) => {
  const seen = new Set<string>();
  const products = rows
    .flatMap((row) => row.items.map((item) => item.product))
    .filter((product): product is NonNullable<typeof product> => {
      if (!product || seen.has(product.name)) return false;
      seen.add(product.name);
      return true;
    })
    .sort((a, b) => Number(Boolean(b.images?.[0])) - Number(Boolean(a.images?.[0])))
    .slice(0, PILE_MAX);

  if (products.length === 0) return null;
  // The top of the pile is the last drawn: the first product.
  const pile = [...products].reverse();
  // A smaller pile keeps the tilts nearest the top.
  const tiltOffset = PILE_MAX - pile.length;

  return (
    <span aria-hidden className="relative aspect-4/3 h-8 shrink-0">
      {pile.map((product, index) => (
        <ProductPhoto
          key={product.name}
          src={product.images?.[0]}
          sizes="43px"
          inset={false}
          className={cn(
            // A quiet hairline, not the card edge nor the photo's inner ring:
            // the photos stay the subject.
            "absolute inset-0 h-8 w-auto corner-s shadow-[0_0_0_0.5px_oklch(0_0_0/9%)]",
            "transition-[rotate,translate] duration-200 ease-lagon",
            PILE_TILTS[tiltOffset + index],
          )}
        />
      ))}
    </span>
  );
};
