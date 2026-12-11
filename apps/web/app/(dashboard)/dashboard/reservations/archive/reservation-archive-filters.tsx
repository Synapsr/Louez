"use client";

import { useTranslations } from "next-intl";

import { RESERVATION_SEARCH_MAX } from "@louez/api/contracts/reservations";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@louez/ui";

import { SearchInput } from "@/components/ui/search-input";

interface ReservationArchiveFiltersProps {
  search: string;
  /** The rental year shown; null for every year. */
  year: number | null;
  /** The years archived rentals start in, newest first. */
  years: number[];
  onSearchChange: (search: string) => void;
  onYearChange: (year: number | null) => void;
}

const ALL_YEARS = "all";

export const ReservationArchiveFilters = ({
  search,
  year,
  years,
  onSearchChange,
  onYearChange,
}: ReservationArchiveFiltersProps) => {
  const t = useTranslations("dashboard.reservations.archive");
  // A year in the URL that holds no archived rental stays offered, so the filter shows it.
  const options = year !== null && !years.includes(year) ? [year, ...years] : years;

  return (
    <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
      <div className="relative min-w-0 flex-1 sm:max-w-sm">
        <SearchInput
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          onClear={() => onSearchChange("")}
          placeholder={t("searchPlaceholder")}
          clearLabel={t("clearSearch")}
          aria-label={t("searchPlaceholder")}
          maxLength={RESERVATION_SEARCH_MAX}
        />
      </div>
      <Select
        value={year === null ? ALL_YEARS : String(year)}
        onValueChange={(value: string | null) =>
          onYearChange(value === null || value === ALL_YEARS ? null : Number(value))
        }
      >
        <SelectTrigger className="w-full sm:w-44" aria-label={t("yearLabel")}>
          <SelectValue>{year === null ? t("allYears") : String(year)}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL_YEARS} label={t("allYears")}>
            {t("allYears")}
          </SelectItem>
          {options.map((option) => (
            <SelectItem key={option} value={String(option)} label={String(option)}>
              {option}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
};
