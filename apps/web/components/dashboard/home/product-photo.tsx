"use client";

import { ProductImage } from "@/components/product/product-image";
import { cn } from "@louez/utils";

interface ProductPhotoProps {
  src: string | null | undefined;
  sizes: string;
  className?: string;
  /** The photo's own inner edge; off where the caller draws a quieter one. */
  inset?: boolean;
}

/**
 * A product's photo in the back office, 4:3 like every product photo in
 * Louez (callers set its height, the width follows), on white whatever the theme:
 * merchants shoot their gear for the storefront, often cut out on a
 * transparent ground, which a dark tile would swallow. Without a photo, the
 * usual placeholder on the muted tile.
 */
export const ProductPhoto = ({ src, sizes, className, inset }: ProductPhotoProps) => (
  <ProductImage
    src={src}
    alt=""
    sizes={sizes}
    inset={inset}
    containerClassName={cn("aspect-4/3", src && "bg-photo-ground", className)}
  />
);
