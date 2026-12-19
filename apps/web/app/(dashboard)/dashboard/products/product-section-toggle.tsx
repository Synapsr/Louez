"use client";

import { ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";

import { cn } from "@louez/utils";

import type { ProductSection } from "./utils/util.product-sections";

/** A section of the list as drawn: whether it shows its rows, and how to fold it. */
export interface FoldableSection extends ProductSection {
  isExpanded: boolean;
  /** Folds or opens the section (`all`: every section, the way this one goes). */
  toggle?: (all: boolean) => void;
}

/**
 * A section's title as a button that folds it: the chevron turns, the name
 * and the count stay, folded or not.
 */
export const SectionToggle = ({
  section,
  className,
}: {
  section: FoldableSection;
  className?: string;
}) => {
  const t = useTranslations("dashboard.products.grouping");

  return (
    <button
      type="button"
      aria-expanded={section.isExpanded}
      data-section-toggle={section.id}
      onClick={(event) => section.toggle?.(event.altKey)}
      className={cn(
        "flex w-full cursor-pointer items-center gap-s text-start font-medium outline-none",
        "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        className,
      )}
    >
      <ChevronDown
        aria-hidden="true"
        className={cn(
          "text-muted-foreground size-4 shrink-0 transition-transform duration-150 motion-reduce:transition-none",
          !section.isExpanded && "-rotate-90",
        )}
      />
      {section.category?.name ?? t("uncategorized")}
      <span className="text-muted-foreground font-normal tabular-nums">
        {section.products.length}
      </span>
    </button>
  );
};
