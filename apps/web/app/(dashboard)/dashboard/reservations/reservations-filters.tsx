"use client";

import { useEffect, useRef, useState } from "react";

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

import type { ReservationPaymentMethod } from "@louez/api/contracts/reservations";

import { TimelineResetFiltersButton } from "./calendar/timeline-controls";
import { reservationListParsers } from "./reservations-list-query";
import type { ReservationCounts } from "./reservations-types";
import { usePrefetchReservationList, useReservationListState } from "./use-reservation-list";

interface ReservationsFiltersProps {
  counts: ReservationCounts;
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
// The order the select shows them in: online payments first.
const PAYMENT_METHOD_KEYS = [
  "stripe",
  "cash",
  "card",
  "transfer",
  "check",
  "other",
] as const satisfies readonly ReservationPaymentMethod[];

export const ReservationsFilters = ({ counts, endSlot }: ReservationsFiltersProps) => {
  const t = useTranslations("dashboard.reservations");
  const tTimeline = useTranslations("dashboard.calendar.timeline");
  const [listState, setListState] = useReservationListState();
  const prefetchList = usePrefetchReservationList();
  const currentStatus = listState.status ?? "all";
  const currentPeriod = listState.period ?? "all";
  const currentPaymentMethod = listState.paymentMethod ?? "all";
  const currentSearch = listState.search ?? "";

  // The field answers each keystroke; the URL, and so the list, follows 300 ms
  // after the last one. `pushedSearchRef` is the last term sent there: a URL
  // search that differs from it came from elsewhere (back, forward, a reset)
  // and replaces what the field shows.
  const [searchQuery, setSearchQuery] = useState(currentSearch);
  const pushedSearchRef = useRef(currentSearch);

  const pushSearch = (term: string) => {
    pushedSearchRef.current = term;
    void setListState({ search: term || null, page: null });
  };
  const handleSearch = useDebouncedCallback(pushSearch, 300);

  useEffect(() => {
    if (currentSearch === pushedSearchRef.current) return;
    pushedSearchRef.current = currentSearch;
    handleSearch.cancel();
    setSearchQuery(currentSearch);
  }, [currentSearch, handleSearch]);

  // Every filter starts the list again from its first page.
  const handleStatusChange = (value: string) => {
    const status = reservationListParsers.status.parse(value);
    void setListState({
      status: status === "all" ? null : status,
      operation: null,
      page: null,
    });
  };

  // What a status tab would show, loaded while the pointer is on it.
  const prefetchStatus = (value: string) => {
    const status = reservationListParsers.status.parse(value);
    if (status === null || status === currentStatus) return;
    prefetchList({ status: status === "all" ? null : status, operation: null, page: 1 });
  };

  const handlePeriodChange = (value: string | null) => {
    if (value === null) return;
    void setListState({
      period: reservationListParsers.period.parse(value),
      operation: null,
      page: null,
    });
  };

  const handlePaymentMethodChange = (value: string | null) => {
    if (value === null) return;
    void setListState({
      paymentMethod: reservationListParsers.paymentMethod.parse(value),
      page: null,
    });
  };

  const updateSearchQuery = (term: string) => {
    setSearchQuery(term);
    handleSearch(term);
  };

  const clearSearchQuery = () => {
    setSearchQuery("");
    handleSearch.cancel();
    if (currentSearch) pushSearch("");
  };

  // One way back to the whole list: every filter, the search and the page.
  const isNarrowed =
    currentStatus !== "all" ||
    currentPeriod !== "all" ||
    currentPaymentMethod !== "all" ||
    Boolean(searchQuery || currentSearch) ||
    Boolean(listState.operation);

  const resetFilters = () => {
    setSearchQuery("");
    handleSearch.cancel();
    pushedSearchRef.current = "";
    void setListState({
      status: null,
      period: null,
      paymentMethod: null,
      search: null,
      operation: null,
      page: null,
    });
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
        touch
        className={cn(width, currentPeriod !== "all" && ACTIVE_FILTER_CONTROL)}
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
        touch
        className={cn(width, currentPaymentMethod !== "all" && ACTIVE_FILTER_CONTROL)}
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

  // A status with its count: the requests waiting read as a notification, in
  // the notification colour (the sidebar's counter); the other counts stay neutral.
  const statusWithCount = (key: string, isActive: boolean) => {
    const count = getCount(key);
    const isNotification = key === "pending" && count > 0;

    return (
      <>
        {getStatusLabel(key)}
        <Badge
          variant={isNotification ? "notification" : "tertiary"}
          size={isNotification ? "count" : "sm"}
          className={cn(!isNotification && isActive && "text-foreground")}
        >
          {count}
        </Badge>
      </>
    );
  };

  // The phone sheet's badge: the filters it holds that are not the default.
  const sheetActiveCount =
    (currentPeriod !== "all" ? 1 : 0) + (currentPaymentMethod !== "all" ? 1 : 0);
  // The sheet's own reset: only what it holds (period, payment method); the
  // status tabs and the search above it stay as they are.
  const resetSheetFilters = () => {
    void setListState({ period: null, paymentMethod: null, page: null });
  };

  return (
    <div className="space-y-xl">
      {/* Row 1: Status filter — underlined tabs, so it reads as "narrow the
          data" next to the segmented view switcher above it */}
      <div className="h-[41px] overflow-x-auto max-lg:hidden">
        <Tabs
          className="w-max"
          value={currentStatus}
          onValueChange={(value) => handleStatusChange(value as string)}
        >
          {/* Seven counted tabs, spaced as the notifications' pills: 4px
              apart, so each reads as its own item, with their 12px inset
              (the theme gives 16px, hence the `!`) and 2px less between a
              label and its count, so they stay whole at 1024. Narrower, a
              select takes over below. */}
          <TabsList variant="underline" className="gap-x-xs">
            {STATUS_KEYS.map((key) => (
              <TabsTab
                key={key}
                value={key}
                className="gap-xs px-l!"
                onPointerEnter={() => prefetchStatus(key)}
              >
                {statusWithCount(key, currentStatus === key)}
              </TabsTab>
            ))}
          </TabsList>
        </Tabs>
      </div>

      {/* Narrower than 1024 the seven tabs would scroll sideways: one select
          holds them, with the same counts, tinted once it narrows the list. */}
      <Select value={currentStatus} onValueChange={(value) => value && handleStatusChange(value)}>
        <SelectTrigger
          aria-label={tTimeline("statusFilter")}
          touch
          className={cn(
            "w-full sm:w-64 lg:hidden",
            currentStatus !== "all" && ACTIVE_FILTER_CONTROL,
          )}
        >
          <SelectValue>
            <span className="flex items-center gap-s">
              {statusWithCount(currentStatus, true)}
            </span>
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {STATUS_KEYS.map((key) => (
            <SelectItem key={key} value={key} label={getStatusLabel(key)}>
              <span className="flex items-center gap-s">
                {statusWithCount(key, currentStatus === key)}
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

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
            canReset={sheetActiveCount > 0}
            onReset={resetSheetFilters}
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
