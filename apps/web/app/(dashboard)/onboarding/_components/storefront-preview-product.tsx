import { cn } from "@louez/utils";

import { readableTextColor } from "../_lib/util.preview-color";
import { ProductPlaceholderArt, type ProductPlaceholderShape } from "./product-placeholder-art";

interface StorefrontPreviewProductProps {
  isDark: boolean;
  primaryColor: string;
  ctaLabel: string;
  /** A sample price, already formatted in the store's currency. */
  price: string;
  shape: ProductPlaceholderShape;
}

/** One product card of the onboarding storefront preview. */
export const StorefrontPreviewProduct = ({
  isDark,
  primaryColor,
  ctaLabel,
  price,
  shape,
}: StorefrontPreviewProductProps) => {
  const bar = isDark ? "bg-zinc-800" : "bg-zinc-200";

  return (
    <div
      className={cn(
        "space-y-l corner-l edge-s p-l transition-colors duration-500",
        isDark ? "border-zinc-800 bg-zinc-950" : "border-zinc-200 bg-white",
      )}
    >
      {/* The storefront's neutral photo ground: the store colour never tints it. */}
      <div
        className={cn(
          "aspect-4/3 overflow-hidden corner-m transition-colors duration-500",
          isDark ? "bg-zinc-900" : "bg-zinc-100",
        )}
      >
        <ProductPlaceholderArt shape={shape} isDark={isDark} />
      </div>
      <div className="space-y-m px-xxs">
        <div className={cn("h-2.5 w-3/4 corner-full transition-colors duration-500", bar)} />
        <p
          className={cn(
            "text-body-s font-heavy tabular-nums transition-colors duration-500",
            isDark ? "text-zinc-100" : "text-zinc-900",
          )}
        >
          {price}
        </p>
      </div>
      <div
        className={cn(
          "flex h-8 items-center justify-center",
          "corner-m",
          "text-body-s font-medium",
          "transition-colors duration-500",
        )}
        style={{
          backgroundColor: primaryColor,
          color: readableTextColor(primaryColor),
        }}
      >
        {ctaLabel}
      </div>
    </div>
  );
};
