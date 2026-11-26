"use client";

import Link from "next/link";

import { Plus, SearchX } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";

import { DashboardIconTile } from "@/components/dashboard/shared/dashboard-icon-tile";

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
    <section className="flex flex-col items-center justify-center gap-4 px-4 py-12 text-center sm:py-16">
      <DashboardIconTile icon={SearchX} accent="neutral" />
      <h2 className="font-semibold text-balance">{search ? t("filter.noResultsForSearch", { search }) : t("filter.noResults")}</h2>
      <div className="flex flex-wrap items-center justify-center gap-2">
        {onClearSearch && (
          <Button variant="outline" className="max-sm:h-11" onClick={onClearSearch}>
            {t("clearSearch")}
          </Button>
        )}
        {onResetFilters && (
          <Button variant="outline" className="max-sm:h-11" onClick={onResetFilters}>
            {t("filter.reset")}
          </Button>
        )}
        {!readOnly && (
          <Button
            variant="outline"
            className="max-sm:h-11"
            render={<Link href="/dashboard/customers/new?source=customers_page" />}
          >
            <Plus />
            {t("addCustomer")}
          </Button>
        )}
      </div>
    </section>
  );
};
