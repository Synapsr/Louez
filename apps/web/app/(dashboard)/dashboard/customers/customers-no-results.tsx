"use client";

import Link from "next/link";

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";

import { FilteredEmptyState } from "@/components/dashboard/shared/filtered-empty-state";

interface CustomersNoResultsProps {
  /** The search that found nothing, named in the title. */
  search?: string;
  /** Shown when a search narrows the list. */
  onClearSearch?: () => void;
  /** Shown when a filter narrows the list. */
  onResetFilters?: () => void;
  /** The landing demos: no way out to the real "new customer" page. */
  readOnly?: boolean;
}

/**
 * The store has customers, none match: say so, offer the way back, and only
 * then the way to create one, so a search that missed does not end in a duplicate.
 */
export const CustomersNoResults = ({
  search,
  onClearSearch,
  onResetFilters,
  readOnly = false,
}: CustomersNoResultsProps) => {
  const t = useTranslations("dashboard.customers");

  return (
    <FilteredEmptyState
      title={search ? t("filter.noResultsForSearch", { search }) : t("filter.noResults")}
      illustration="customers"
      description={t("filter.noResultsDescription")}
      onClearSearch={onClearSearch}
      clearSearchLabel={t("clearSearch")}
      onResetFilters={onResetFilters}
      resetFiltersLabel={t("filter.reset")}
      actions={
        readOnly ? null : (
          <Button
            variant="outline"
            render={<Link href="/dashboard/customers/new?source=customers_page" />}
          >
            <Plus />
            {t("addCustomer")}
          </Button>
        )
      }
    />
  );
};
