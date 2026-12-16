import { cn } from "@louez/utils";

import { ProductPlaceholderArt } from "../_components/product-placeholder-art";

interface ThemeStorefrontPreviewProps {
  theme: "light" | "dark";
  primaryColor: string;
}

const TILES = ["hills", "peak", "dunes"] as const;

/**
 * Thumbnail of the storefront in one theme, drawn like the empty states: quiet
 * skeleton lines, photo tiles with their landscape, and the store colour on the
 * action only. The choice is about what customers see, so the card shows a
 * storefront, not the back office.
 */
export const ThemeStorefrontPreview = ({ theme, primaryColor }: ThemeStorefrontPreviewProps) => {
  const isDark = theme === "dark";
  const bar = isDark ? "bg-white/14" : "bg-black/9";

  return (
    <div
      aria-hidden="true"
      className={cn(
        "flex h-19 flex-col gap-s corner-m p-m",
        isDark
          ? "bg-zinc-950 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.08)]"
          : "bg-white shadow-[inset_0_0_0_1px_rgb(0_0_0/0.08)]",
      )}
    >
      <div className="flex items-center justify-between">
        <span className={cn("h-1.5 w-8 corner-full", bar)} />
        <span
          className="h-2 w-5 corner-full transition-colors duration-500"
          style={{ backgroundColor: primaryColor }}
        />
      </div>
      <div className="grid flex-1 grid-cols-3 gap-xs">
        {TILES.map((shape) => (
          <span
            key={shape}
            className={cn("overflow-hidden corner-s", isDark ? "bg-zinc-900" : "bg-zinc-100")}
          >
            <ProductPlaceholderArt shape={shape} isDark={isDark} />
          </span>
        ))}
      </div>
    </div>
  );
};
