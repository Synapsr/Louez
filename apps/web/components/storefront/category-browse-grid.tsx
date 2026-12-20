"use client";

import type { ReactNode } from "react";

import { useTranslations } from "next-intl";

import { LayersIcon, ProductIcon, TagIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

import { SectionHeader } from "@/components/storefront/ui/section-header";
import { StorefrontLink } from "@/components/storefront/ui/storefront-link";
import { SharedImage } from "@/components/ui/shared-image";

/** Reserved `?category=` values, so "browse everything" and "no category" stay
 * distinguishable from "nothing picked yet" (no param at all). */
export const ALL_CATEGORIES_VALUE = "all";
export const UNCATEGORIZED_CATEGORY_VALUE = "uncategorized";

export interface CategoryBrowseEntry {
  /** A category id, or one of the reserved values above. */
  id: string;
  name: string;
  description?: string | null;
  imageUrl?: string | null;
  /** Products in this bucket that can be booked for the selected dates. */
  availableCount: number;
  /** Products in this bucket, availability aside. Shown while availability loads. */
  totalCount: number;
  variant: "category" | "uncategorized" | "all";
  /**
   * Store-relative catalog link. When set the tile is a real link
   * (crawlable, middle-clickable); otherwise it is a button firing `onSelect`.
   */
  href?: string;
}

interface CategoryBrowseGridProps {
  entries: CategoryBrowseEntry[];
  /** While true the cards show the total count instead of the available count. */
  isAvailabilityLoading: boolean;
  /**
   * Surfaces without selected dates (the homepage) have no availability to
   * report at all, so the cards advertise the bucket size permanently.
   */
  showTotalsOnly?: boolean;
  /** The grid owns its heading by default; pass false when the host section already has one. */
  showTitle?: boolean;
  /** Client-side selection, for entries without an `href`. */
  onSelect?: (categoryId: string) => void;
  className?: string;
}

const VARIANT_ICON = {
  category: LayersIcon,
  uncategorized: TagIcon,
  all: ProductIcon,
} as const;

/** Same surface as a product card: inset image, hairline that darkens, image zoom. */
const tileClassName =
  "group flex h-full w-full flex-col gap-m corner-xl bg-card text-left shadow-card outline-none transition-shadow duration-150 hover:ring-1 hover:ring-foreground/12 focus-visible:ring-2 focus-visible:ring-ring";

interface CategoryTileProps {
  entry: CategoryBrowseEntry;
  onSelect?: (categoryId: string) => void;
  children: ReactNode;
}

const CategoryTile = ({ entry, onSelect, children }: CategoryTileProps) =>
  entry.href ? (
    <StorefrontLink href={entry.href} className={tileClassName}>
      {children}
    </StorefrontLink>
  ) : (
    <button type="button" onClick={() => onSelect?.(entry.id)} className={tileClassName}>
      {children}
    </button>
  );

/**
 * Category tiles: image or icon, name, product count. Each tile is a link
 * when the entry carries an `href` (home page) or a button when the host
 * filters in place (catalog).
 */
export const CategoryBrowseGrid = ({
  entries,
  isAvailabilityLoading,
  showTotalsOnly = false,
  showTitle = true,
  onSelect,
  className,
}: CategoryBrowseGridProps) => {
  const t = useTranslations("storefront.availability");

  if (entries.length === 0) return null;

  const showTotals = showTotalsOnly || isAvailabilityLoading;

  return (
    <div className={cn("flex flex-col gap-l", className)} data-slot="category-browse-grid">
      {showTitle ? (
        <SectionHeader
          title={t("categoryBrowse.title")}
          level="h2"
          size="subtitle"
          className="mb-zero sm:mb-zero"
        />
      ) : null}

      <ul className="grid grid-cols-2 gap-l md:grid-cols-3 md:gap-xl lg:grid-cols-4">
        {entries.map((entry) => {
          const Icon = VARIANT_ICON[entry.variant];
          const isAll = entry.variant === "all";
          const countLabel = showTotals
            ? t("productCountPlural", { count: entry.totalCount })
            : t("categoryBrowse.availableCount", { count: entry.availableCount });

          return (
            <li key={entry.id} className="flex">
              <CategoryTile entry={entry} onSelect={onSelect}>
                {/* Inset image, as on the product card: the frame's radius is
                    concentric with the tile's (outer = inner + padding). */}
                <div className="p-xs pb-zero">
                  <div className="relative aspect-4/3 overflow-hidden corner-l bg-muted shadow-hairline">
                    {entry.imageUrl ? (
                      <SharedImage
                        src={entry.imageUrl}
                        alt=""
                        fill
                        sizes="(max-width: 767px) 50vw, (max-width: 1023px) 33vw, 25vw"
                        fallbackIcon={Icon}
                        containerClassName="absolute inset-0 rounded-none"
                        // `scale` is its own property in Tailwind v4, not part of `transform`.
                        className="object-cover motion-safe:transition-[opacity,scale] motion-safe:duration-[400ms] motion-safe:ease-out motion-safe:group-hover:scale-[1.04]"
                      />
                    ) : (
                      <div
                        aria-hidden="true"
                        className="absolute inset-0 flex items-center justify-center text-muted-foreground"
                      >
                        <Icon className="size-8" />
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-col gap-xs px-m pb-m">
                  <h3
                    className={cn(
                      "line-clamp-1 text-body-m font-medium sm:text-body-l",
                      isAll && "font-heavy",
                    )}
                  >
                    {entry.name}
                  </h3>
                  {entry.description ? (
                    <p className="line-clamp-1 text-body-s text-muted-foreground">
                      {entry.description}
                    </p>
                  ) : null}
                  <p
                    className={cn(
                      "text-body-s tabular-nums",
                      showTotals ? "text-muted-foreground" : "font-medium text-success",
                    )}
                  >
                    {countLabel}
                  </p>
                </div>
              </CategoryTile>
            </li>
          );
        })}
      </ul>
    </div>
  );
};
