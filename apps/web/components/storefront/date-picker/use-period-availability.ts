"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";

import { storefrontQueries } from "@/lib/queries/storefront.queries";
import type { RentalPeriodRules } from "@/lib/utils/util.rental-period";

import type { RentalDateCoreState, RentalPeriodValue } from "./core/types";
import { buildCalendarAvailabilityCandidates } from "./util.calendar-availability";

/** A local availability source, which replaces both live checks. */
export interface SuppliedPeriodAvailability {
  isDayUnavailable: (day: Date) => boolean;
  isPeriodAvailable: (period: RentalPeriodValue) => boolean;
}

interface PeriodAvailabilityOptions {
  core: RentalDateCoreState;
  rules: RentalPeriodRules;
  /** The first month the calendar shows, and how many it shows. */
  month: Date;
  months: number;
  productId?: string;
  supplied?: SuppliedPeriodAvailability;
}

/**
 * What the store says of a draft: which days of the shown months would give a
 * period it cannot book, and whether the chosen period can be booked. Both
 * checks run beside the calendar, never in its way, and an answer only ever
 * speaks for the periods it was asked about: a late one can never clear a
 * newer period.
 */
export const usePeriodAvailability = ({
  core,
  rules,
  month,
  months,
  productId,
  supplied,
}: PeriodAvailabilityOptions) => {
  const live = Boolean(productId) && !supplied;
  const { startDate, endDate, startTime, endTime, endIsAuto, activeField, isDateDisabled } = core;

  // Each day is asked as the period a tap on it would give. Built from the
  // draft's own fields, not the core object rebuilt on every render: a render
  // alone never asks again (today's first slot moves with the clock).
  const candidates = useMemo(
    () =>
      live
        ? buildCalendarAvailabilityCandidates({
            core: {
              startDate,
              endDate,
              startTime,
              endTime,
              endIsAuto,
              activeField,
              isDateDisabled,
            },
            rules,
            month,
            months,
          })
        : [],
    [
      live,
      startDate,
      endDate,
      startTime,
      endTime,
      endIsAuto,
      activeField,
      isDateDisabled,
      rules,
      month,
      months,
    ],
  );
  const calendar = useQuery({
    ...storefrontQueries.calendar({
      productId: productId ?? "",
      periods: candidates.map((candidate) => ({
        startDate: candidate.startDate,
        endDate: candidate.endDate,
      })),
    }),
    enabled: live && candidates.length > 0,
  });
  const availability = useQuery({
    ...storefrontQueries.availability({
      productIds: productId ? [productId] : [],
      startDate: core.period?.start.toISOString() ?? "",
      endDate: core.period?.end.toISOString() ?? "",
    }),
    enabled: live && core.canSubmit,
  });

  const unavailableDays = useMemo(
    () =>
      new Set(
        candidates
          .filter((_, index) => calendar.data?.[index]?.available === false)
          .map(({ day }) => day),
      ),
    [candidates, calendar.data],
  );

  if (supplied) {
    const canSubmit = Boolean(
      core.canSubmit && core.period && supplied.isPeriodAvailable(core.period),
    );
    return {
      isDayUnavailable: supplied.isDayUnavailable,
      isChecking: false,
      isCheckingPeriod: false,
      failed: false,
      unavailable: core.canSubmit && !canSubmit,
      canSubmit,
      retry: () => {},
    };
  }

  const product = availability.data?.products.find((entry) => entry.productId === productId);
  const periodAvailable =
    Boolean(product) &&
    product?.availableQuantity !== 0 &&
    availability.data?.businessHoursValidation?.valid !== false &&
    availability.data?.advanceNoticeValidation?.valid !== false;
  const isCheckingPeriod = live && core.canSubmit && availability.isFetching;
  // A cached answer being asked again does not count until it is fresh.
  const canSubmit =
    core.canSubmit &&
    (!live || (!availability.isFetching && !availability.isError && periodAvailable));

  return {
    isDayUnavailable: live
      ? (day: Date) => unavailableDays.has(format(day, "yyyy-MM-dd"))
      : undefined,
    /** The shown days or the chosen period are being checked. */
    isChecking: live && (calendar.isFetching || isCheckingPeriod),
    /** The chosen period is being checked: "Validate" waits for the answer. */
    isCheckingPeriod,
    failed: live && (calendar.isError || (core.canSubmit && availability.isError)),
    unavailable:
      live &&
      core.canSubmit &&
      !availability.isPending &&
      !availability.isFetching &&
      !availability.isError &&
      !canSubmit,
    canSubmit,
    retry: () => {
      void calendar.refetch();
      if (core.canSubmit) void availability.refetch();
    },
  };
};
