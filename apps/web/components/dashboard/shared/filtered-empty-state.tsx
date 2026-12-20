"use client";

import type { ReactNode } from "react";

import { Button } from "@louez/ui";
import type { EmptyIllustrationVariant } from "@louez/ui/components/empty-illustration";

import { HomeEmptyState } from "@/components/dashboard/home/home-empty-state";

interface FilteredEmptyStateProps {
  /** « Aucun … ne correspond » — with the search term when there is one. */
  title: string;
  /** The line drawing of the list's rows; a plain list by default. */
  illustration?: EmptyIllustrationVariant;
  /** A line under the title, e.g. what to try next. */
  description?: ReactNode;
  /** Shown when a search narrows the list. */
  onClearSearch?: () => void;
  clearSearchLabel?: string;
  /** Shown when a filter narrows the list. */
  onResetFilters?: () => void;
  resetFiltersLabel?: string;
  /** Anything after the way back (e.g. « Créer … »). */
  actions?: ReactNode;
}

/**
 * Items exist, none match: say so and offer the way back — clear the search,
 * reset the filters — before anything else. Drawn like the other empty
 * states of the dashboard: the list's line drawing, a title, one line.
 */
export function FilteredEmptyState({
  title,
  illustration = "list",
  description,
  onClearSearch,
  clearSearchLabel,
  onResetFilters,
  resetFiltersLabel,
  actions,
}: FilteredEmptyStateProps) {
  const clearSearch =
    onClearSearch && clearSearchLabel ? (
      <Button variant="outline" onClick={onClearSearch}>
        {clearSearchLabel}
      </Button>
    ) : null;
  const resetFilters =
    onResetFilters && resetFiltersLabel ? (
      <Button variant="outline" onClick={onResetFilters}>
        {resetFiltersLabel}
      </Button>
    ) : null;
  const hasActions = Boolean(clearSearch || resetFilters || actions);

  return (
    <section className="flex sm:py-xxl">
      <HomeEmptyState
        illustration={illustration}
        title={title}
        description={description}
        action={
          hasActions ? (
            <>
              {clearSearch}
              {resetFilters}
              {actions}
            </>
          ) : undefined
        }
      />
    </section>
  );
}
