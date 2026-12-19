"use client";

import { cn } from "@louez/utils";

import { ProductPhoto } from "./product-photo";

/** A small pile reads as "several things"; more would only blur it. */
const PILE_MAX = 3;

/**
 * Each photo set askew, like a stack on the counter, bottom to top. Every
 * photo under the top one shows a clear edge on its own side, so two
 * products read as two, not as one photo with a cut corner. When the row
 * (`group`) is hovered or focused, the pile fans out a little more (not
 * under reduced motion).
 */
const FAN_LEFT =
  "-rotate-9 -translate-x-1.5 motion-safe:group-hover:-rotate-15 motion-safe:group-hover:-translate-x-3 motion-safe:group-focus-visible:-rotate-15 motion-safe:group-focus-visible:-translate-x-3";
const FAN_RIGHT =
  "rotate-7 translate-x-1.5 motion-safe:group-hover:rotate-12 motion-safe:group-hover:translate-x-3 motion-safe:group-focus-visible:rotate-12 motion-safe:group-focus-visible:translate-x-3";
const PILE_TILTS: Record<number, string[]> = {
  1: ["rotate-0"],
  // Two: the one below leans right, the top one a touch left, apart.
  2: [
    "rotate-8 translate-x-2.5 motion-safe:group-hover:rotate-12 motion-safe:group-hover:translate-x-3.5 motion-safe:group-focus-visible:rotate-12 motion-safe:group-focus-visible:translate-x-3.5",
    "-rotate-4 -translate-x-1 motion-safe:group-hover:-rotate-6 motion-safe:group-hover:-translate-x-2 motion-safe:group-focus-visible:-rotate-6 motion-safe:group-focus-visible:-translate-x-2",
  ],
  3: [FAN_LEFT, FAN_RIGHT, "rotate-0"],
};

/** `sm` for the home's overdue line, `lg` for the reservations list. */
const SIZES = {
  sm: { height: "h-8", sizes: "43px" },
  lg: { height: "h-10", sizes: "54px" },
} as const;

export interface ProductPileItem {
  /** Tells one product from another: the same product is drawn once. */
  key: string;
  src: string | null | undefined;
}

interface ProductPileProps {
  products: ProductPileItem[];
  size?: keyof typeof SIZES;
  className?: string;
}

/**
 * A few product photos piled on one another: the owner recognises the gear
 * before reading a word. Photos come first; products without one only fill
 * the pile when needed. The parent row carries `group` for the fan-out.
 */
export const ProductPile = ({ products, size = "sm", className }: ProductPileProps) => {
  const seen = new Set<string>();
  const shown = products
    .filter((product) => {
      if (seen.has(product.key)) return false;
      seen.add(product.key);
      return true;
    })
    .sort((a, b) => Number(Boolean(b.src)) - Number(Boolean(a.src)))
    .slice(0, PILE_MAX);

  if (shown.length === 0) return null;
  // The top of the pile is the last drawn: the first product.
  const pile = [...shown].reverse();
  const tilts = PILE_TILTS[pile.length] ?? [];
  const { height, sizes } = SIZES[size];

  return (
    // The tilted photos overflow the box: callers leave them room (`mx-m`).
    <span aria-hidden className={cn("relative aspect-4/3 shrink-0", height, className)}>
      {pile.map((product, index) => (
        <ProductPhoto
          key={product.key}
          src={product.src}
          sizes={sizes}
          inset={false}
          className={cn(
            // A quiet hairline, not the card edge nor the photo's inner ring:
            // the photos stay the subject.
            "absolute inset-0 w-auto corner-s shadow-[0_0_0_0.5px_oklch(0_0_0/9%)]",
            height,
            "transition-[rotate,translate] duration-200 ease-lagon",
            tilts[index],
          )}
        />
      ))}
    </span>
  );
};
