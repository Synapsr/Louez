"use client";

import { SearchIcon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@louez/utils";
import { IconTile } from "@louez/ui/components/icon-tile";

import { RentalPeriodPicker } from "@/components/storefront/date-picker/rental-period-picker";
import type { RentalPeriodValue } from "@/components/storefront/date-picker/core/types";
import type { RentalPeriodRules } from "@/lib/utils/util.rental-period";

interface HeaderSearchCapsuleViewProps {
  rules: RentalPeriodRules;
  className?: string;
  query: string;
  period: RentalPeriodValue | null;
  onQueryChange: (value: string) => void;
  onClear: () => void;
  onSubmit: () => void;
  onPeriodChange: (value: RentalPeriodValue) => void;
}

/** Shared search and date controls, independent of routing and cart storage. */
export const HeaderSearchCapsuleView = ({
  rules,
  className,
  query,
  period,
  onQueryChange,
  onClear,
  onSubmit,
  onPeriodChange,
}: HeaderSearchCapsuleViewProps) => {
  const t = useTranslations("storefront.catalog");

  return (
    <form
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
      className={cn(
        "@container/header-search flex h-12 items-center",
        "corner-full edge-s p-xxs",
        "border-border bg-card",
        className,
      )}
      data-slot="header-search-capsule"
    >
      <div className="flex h-10 min-w-0 flex-1 items-center gap-xs corner-full ps-xl pe-xs has-[input:focus-visible]:ring-2 has-[input:focus-visible]:ring-ring">
        <input
          type="text"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          aria-label={t("search")}
          placeholder={t("searchPlaceholder")}
          // 16 px under `md`, or iOS zooms the page on focus.
          className="min-w-0 flex-1 bg-transparent text-body-l outline-none placeholder:text-muted-foreground md:text-body-m"
        />
        {query ? (
          <button
            type="button"
            onClick={onClear}
            aria-label={t("clearSearch")}
            className={cn(
              "flex size-8 shrink-0 items-center justify-center",
              "corner-full",
              "text-muted-foreground transition-colors",
              "hover:bg-muted hover:text-foreground",
            )}
          >
            <XIcon aria-hidden className="size-4" />
          </button>
        ) : null}
      </div>

      <span aria-hidden className="h-6 w-px shrink-0 bg-border" />

      <RentalPeriodPicker
        layout="compact"
        value={period}
        rules={rules}
        onChange={onPeriodChange}
        className={cn(
          "h-10 max-w-1/2 shrink-0 [&>span]:min-w-0",
          "@max-md/header-search:w-11 @max-md/header-search:px-zero",
          "corner-full edge-none px-l",
          "bg-transparent",
          "hover:bg-muted dark:bg-transparent",
        )}
      />

      {/* The submit key is the tile itself: a button, so not hidden. */}
      <IconTile
        render={<button type="submit" aria-label={t("search")} />}
        aria-hidden={false}
        size="lg"
        shape="round"
        tone="primary"
        variant="solid"
        className="ms-xs transition-colors hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <SearchIcon aria-hidden className="size-4" />
      </IconTile>
    </form>
  );
};
