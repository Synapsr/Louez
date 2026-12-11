"use client";

import type { ReactNode } from "react";

import { Button } from "@louez/ui";
import {
  EmptyState,
  EmptyStateActions,
  EmptyStateMedia,
  EmptyStateTitle,
} from "@louez/ui/components/empty-state";
import { IconTile } from "@louez/ui/components/icon-tile";
import { NoResultsLineIcon } from "@louez/ui/icons";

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
 * shared. Its picture is the page's white key (`EmptyKey`, 64px).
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
    <EmptyState
      size="page"
      render={<section />}
      className="gap-xl sm:py-[calc(var(--space-xxl)*8/3)]"
    >
      <EmptyStateMedia>
        <IconTile variant="key" size="2xl" className="animate-enter">
          <NoResultsLineIcon size={28} strokeWidth={1.3} aria-hidden />
        </IconTile>
      </EmptyStateMedia>
      <EmptyStateTitle render={<h2 />} className="font-heavy text-balance">
        {title}
      </EmptyStateTitle>
      <EmptyStateActions>
        {onClearSearch && clearSearchLabel ? (
          <Button variant="outline" touch onClick={onClearSearch}>
            {clearSearchLabel}
          </Button>
        ) : null}
        {onResetFilters && resetFiltersLabel ? (
          <Button variant="outline" touch onClick={onResetFilters}>
            {resetFiltersLabel}
          </Button>
        ) : null}
        {actions}
      </EmptyStateActions>
    </EmptyState>
  );
}
