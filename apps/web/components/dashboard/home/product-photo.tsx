"use client";

import { ProductImage } from "@/components/product/product-image";
import { cn } from "@louez/utils";

interface ProductPhotoProps {
  src: string | null | undefined;
  sizes: string;
  className?: string;
}

/**
 * A product's photo on the home, square, on white whatever the theme:
 * merchants shoot their gear for the storefront, often cut out on a
 * transparent ground, which a dark tile would swallow. Without a photo, the
 * usual placeholder on the muted tile.
 */
export const ProductPhoto = ({ src, sizes, className }: ProductPhotoProps) => (
  <ProductImage
    src={src}
    alt=""
    sizes={sizes}
    containerClassName={cn("aspect-square", src && "bg-photo-ground", className)}
  />
);
