"use client";

import type { ReactNode } from "react";

import { Button } from "@louez/ui";
import { NoResultsLineIcon } from "@louez/ui/icons";

import { EmptyKey } from "@/components/dashboard/shared/empty-key";

interface FilteredEmptyStateProps {
  /** « Aucun … ne correspond » — with the search term when there is one. */
  title: string;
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
 * reset the filters — before anything else. The customers list's pattern,
 * shared.
 */
export function FilteredEmptyState({
  title,
  onClearSearch,
  clearSearchLabel,
  onResetFilters,
  resetFiltersLabel,
  actions,
}: FilteredEmptyStateProps) {
  return (
    <section className="flex flex-col items-center justify-center gap-4 px-4 py-12 text-center sm:py-16">
      <EmptyKey icon={NoResultsLineIcon} className="animate-enter" />
      <h2 className="font-semibold text-balance">{title}</h2>
      <div className="flex flex-wrap items-center justify-center gap-2">
        {onClearSearch && clearSearchLabel ? (
          <Button variant="outline" className="max-sm:h-11" onClick={onClearSearch}>
            {clearSearchLabel}
          </Button>
        ) : null}
        {onResetFilters && resetFiltersLabel ? (
          <Button variant="outline" className="max-sm:h-11" onClick={onResetFilters}>
            {resetFiltersLabel}
          </Button>
        ) : null}
        {actions}
      </div>
    </section>
  );
}
