"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { useRouter, useSearchParams } from "next/navigation";

import { useTranslations } from "next-intl";
import { useDebouncedCallback } from "use-debounce";

import {
  Badge,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tabs,
  TabsList,
  TabsTab,
} from "@louez/ui";
import { cn } from "@louez/utils";

import { ACTIVE_FILTER_CONTROL } from "@/components/dashboard/shared/filter-states";
import { ListFiltersDrawer, ListFiltersSection } from "@/components/dashboard/shared/list-filters-drawer";
import { LIST_CONTROL, ListToolbar } from "@/components/dashboard/shared/list-toolbar";
import { SearchInput } from "@/components/ui/search-input";

import { TimelineResetFiltersButton } from "./calendar/timeline-controls";

import type { ReservationCounts } from "./reservations-types";

interface ReservationsFiltersProps {
  counts: ReservationCounts;
  currentStatus?: string;
  currentPeriod?: string;
  currentPaymentMethod?: string;
  /** Rendered at the end of the search/period row (e.g. display-mode toggle) */
  endSlot?: React.ReactNode;
}

// The quotes have their own tab: they wait on the customer, not on the counter.
const STATUS_KEYS = [
  "all",
  "pending",
  "quote",
  "confirmed",
  "ongoing",
  "completed",
  "cancelled",
] as const;
const PERIOD_KEYS = ["all", "today", "thisWeek", "thisMonth", "overdue"] as const;
const PAYMENT_METHOD_KEYS = ["stripe", "cash", "card", "transfer", "check", "other"] as const;

/**
 * Everything that narrows the list, besides the search. `operation` comes
 * from the home's « départs / retours du jour » links and has no control of
 * its own here, so the reset is its only way out.
 */
export const RESERVATION_LIST_FILTER_KEYS = ["status", "period", "paymentMethod", "operation"];

export function hasReservationListFilters(searchParams: URLSearchParams): boolean {
  return RESERVATION_LIST_FILTER_KEYS.some((key) => {
    const value = searchParams.get(key);
    return Boolean(value) && value !== "all";
  });
}

export const ReservationsFilters = ({
  counts,
  currentStatus = "all",
  currentPeriod = "all",
  currentPaymentMethod = "all",
  endSlot,
}: ReservationsFiltersProps) => {
  const t = useTranslations("dashboard.reservations");
  const tTimeline = useTranslations("dashboard.calendar.timeline");
  const router = useRouter();
  const searchParams = useSearchParams();

  const currentSearch = searchParams.get("search") || "";
  const [searchQuery, setSearchQuery] = useState(currentSearch);
  const pendingSearchParamsRef = useRef(new Set<string>());
  const latestSearchQueryRef = useRef(currentSearch);
  const navigateToSearchRef = useRef<(term: string, mode?: "push" | "replace") => void>(() => {});

  const createQueryString = useCallback(
    (updates: Record<string, string | null>) => {
      const params = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(updates)) {
        if (value === null || value === "") {
          params.delete(key);
        } else {
          params.set(key, value);
        }
      }
      return params.toString();
    },
    [searchParams],
  );

  const navigateToSearch = useCallback(
    (term: string, mode: "push" | "replace" = "push") => {
      if (term === currentSearch) {
        return;
      }

      pendingSearchParamsRef.current.add(term);
      const href = `/dashboard/reservations?${createQueryString({
        search: term || null,
        page: null,
      })}`;

      if (mode === "replace") {
        router.replace(href);
        return;
      }

      router.push(href);
    },
    [createQueryString, currentSearch, router],
  );

  useEffect(() => {
    navigateToSearchRef.current = navigateToSearch;
  }, [navigateToSearch]);

  // Search route updates can land after newer keystrokes. Ignore values pushed
  // by this component so an older URL state cannot overwrite the local input.
  useEffect(() => {
    if (pendingSearchParamsRef.current.delete(currentSearch)) {
      if (currentSearch !== "" && latestSearchQueryRef.current === "") {
        navigateToSearchRef.current("", "replace");
      }
      return;
    }

    latestSearchQueryRef.current = currentSearch;
    setSearchQuery(currentSearch);
  }, [currentSearch]);

  const handleStatusChange = (value: string) => {
    router.push(
      `/dashboard/reservations?${createQueryString({
        status: value === "all" ? null : value,
        operation: null,
        page: null, // reset page when changing filters
      })}`,
    );
  };

  const handlePeriodChange = (value: string | null) => {
    if (value === null) return;
    router.push(
      `/dashboard/reservations?${createQueryString({
        period: value === "all" ? null : value,
        operation: null,
        page: null,
      })}`,
    );
  };

  const handlePaymentMethodChange = (value: string | null) => {
    if (value === null) return;
    router.push(
      `/dashboard/reservations?${createQueryString({
        paymentMethod: value === "all" ? null : value,
        page: null,
      })}`,
    );
  };

  const handleSearch = useDebouncedCallback((term: string) => {
    navigateToSearch(term);
  }, 300);

  const updateSearchQuery = (term: string) => {
    latestSearchQueryRef.current = term;
    setSearchQuery(term);
    handleSearch(term);
  };

  const clearSearchQuery = () => {
    latestSearchQueryRef.current = "";
    setSearchQuery("");
    handleSearch.cancel();
    navigateToSearch("");
  };

  // One way back to the whole list: every filter, the search and the page.
  const isNarrowed =
    currentStatus !== "all" ||
    currentPeriod !== "all" ||
    currentPaymentMethod !== "all" ||
    Boolean(searchQuery || currentSearch) ||
    Boolean(searchParams.get("operation"));

  const resetFilters = () => {
    latestSearchQueryRef.current = "";
    setSearchQuery("");
    handleSearch.cancel();
    router.push(
      `/dashboard/reservations?${createQueryString({
        status: null,
        period: null,
        paymentMethod: null,
        search: null,
        operation: null,
        page: null,
      })}`,
    );
  };

  const getCount = (status: string): number => {
    if (status === "all") return counts.all;
    return counts[status as keyof Omit<ReservationCounts, "all">] || 0;
  };

  const getStatusLabel = (key: string): string => {
    if (key === "all") return t("filters.all");
    return t(`status.${key}`);
  };

  const getPeriodLabel = (key: string): string => {
    if (key === "all") return t("allPeriods");
    return t(`filters.${key}`);
  };

  // Map period keys to URL values
  const periodUrlMap: Record<string, string> = {
    all: "all",
    today: "today",
    thisWeek: "week",
    thisMonth: "month",
    overdue: "overdue",
  };

  // Map URL values back to keys for display
  const urlToPeriodMap: Record<string, string> = {
    all: "all",
    today: "today",
    week: "thisWeek",
    month: "thisMonth",
    overdue: "overdue",
  };

  // The same two selects inline on a computer and in the phone sheet.
  const periodSelect = (width: string) => (
    <Select value={currentPeriod} onValueChange={handlePeriodChange}>
      <SelectTrigger
        aria-label={t("period")}
        className={cn("h-11 sm:h-9", width, currentPeriod !== "all" && ACTIVE_FILTER_CONTROL)}
      >
        <SelectValue placeholder={t("period")}>
          {getPeriodLabel(urlToPeriodMap[currentPeriod] || "all")}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {PERIOD_KEYS.map((key) => (
          <SelectItem key={key} value={periodUrlMap[key]} label={getPeriodLabel(key)}>
            {getPeriodLabel(key)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  const paymentSelect = (width: string) => (
    <Select value={currentPaymentMethod} onValueChange={handlePaymentMethodChange}>
      <SelectTrigger
        aria-label={t("paymentMethod")}
        className={cn("h-11 sm:h-9", width, currentPaymentMethod !== "all" && ACTIVE_FILTER_CONTROL)}
      >
        <SelectValue placeholder={t("paymentMethod")}>
          {currentPaymentMethod === "all"
            ? t("allPaymentMethods")
            : t(`payment.methods.${currentPaymentMethod}`)}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all" label={t("allPaymentMethods")}>
          {t("allPaymentMethods")}
        </SelectItem>
        {PAYMENT_METHOD_KEYS.map((method) => (
          <SelectItem key={method} value={method} label={t(`payment.methods.${method}`)}>
            {t(`payment.methods.${method}`)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  // The phone sheet's badge: the filters it holds that are not the default.
  const sheetActiveCount =
    (currentPeriod !== "all" ? 1 : 0) + (currentPaymentMethod !== "all" ? 1 : 0);

  return (
    <div className="space-y-4">
      {/* Row 1: Status filter — underlined tabs, so it reads as "narrow the
          data" next to the segmented view switcher above it */}
      <div className="h-[45px] overflow-x-auto sm:h-[41px]">
        <Tabs
          className="w-max"
          value={currentStatus}
          onValueChange={(value) => handleStatusChange(value as string)}
        >
          {/* Seven counted tabs: 2px less between the pills and between a
              label and its count keep them whole at 1024 (they ran 13px past
              the page there); narrower, the strip scrolls. */}
          <TabsList variant="underline" className="gap-x-0">
            {STATUS_KEYS.map((key) => {
              const count = getCount(key);
              const isActive = currentStatus === key;

              return (
                <TabsTab key={key} value={key} className="gap-1">
                  {getStatusLabel(key)}
                  {/* Counts are neutral; requests waiting are a notification,
                      in the notification colour (the sidebar's counter). */}
                  <Badge
                    variant="tertiary"
                    size="sm"
                    className={cn(
                      key === "pending" && count > 0
                        ? "bg-notification text-notification-foreground"
                        : isActive && "text-foreground",
                    )}
                  >
                    {count}
                  </Badge>
                </TabsTab>
              );
            })}
          </TabsList>
        </Tabs>
      </div>

      {/* Row 2: the list bar — what narrows the list, then how it shows. On a
          phone the period and the payment method sit in the « Filtres » sheet,
          next to the search, so the first reservation shows right under it. */}
      <ListToolbar end={endSlot}>
        <SearchInput
          // Wide enough for « Rechercher une réservation... » beside the ⌘ F
          // hint: at w-64 it was cut mid-word.
          groupClassName={cn("min-w-0 flex-1 sm:w-72 sm:flex-none", LIST_CONTROL)}
          value={searchQuery}
          onChange={(event) => updateSearchQuery(event.target.value)}
          onClear={clearSearchQuery}
          placeholder={t("searchReservations")}
          clearLabel={t("clearSearch")}
        />

        <div className="sm:hidden">
          <ListFiltersDrawer
            label={tTimeline("filters")}
            activeCount={sheetActiveCount}
            canReset={isNarrowed}
            onReset={resetFilters}
            resetLabel={tTimeline("resetFilters")}
            applyLabel={tTimeline("applyFilters")}
          >
            <ListFiltersSection title={t("period")}>{periodSelect("w-full")}</ListFiltersSection>
            <ListFiltersSection title={t("payments")}>{paymentSelect("w-full")}</ListFiltersSection>
          </ListFiltersDrawer>
        </div>

        <div className="hidden sm:contents">
          {periodSelect("w-45")}
          {/* Wide enough for « Tous les moyens de paiement », never cut
              (w-60 lost its last letter to the pill's padding). */}
          {paymentSelect("w-64")}
        </div>

        {/* On a phone the sheet's footer carries it, next to the search. */}
        {isNarrowed ? (
          <div className="max-sm:hidden">
            <TimelineResetFiltersButton onReset={resetFilters} />
          </div>
        ) : null}
      </ListToolbar>
    </div>
  );
};
