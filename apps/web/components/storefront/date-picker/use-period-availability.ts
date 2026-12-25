"use client";

import { useEffect, useEffectEvent, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";

import { AVAILABILITY_STALE_TIME, storefrontQueries } from "@/lib/queries/storefront.queries";
import type { RentalPeriodRules } from "@/lib/utils/util.rental-period";

import type { RentalDateCoreState, RentalPeriodValue } from "./core/types";
import { buildCalendarAvailabilityCandidates } from "./util.calendar-availability";

/** A local availability source, which replaces both live checks. */
export interface SuppliedPeriodAvailability {
  isDayUnavailable: (day: Date) => boolean;
  isPeriodAvailable: (period: RentalPeriodValue) => boolean;
}

/**
 * An answer still speaks for now, by the clock rather than the last render: a
 * phone asleep can hold an answer older than its stale time that no timer has
 * marked stale yet.
 */
const isFreshAnswer = (updatedAt: number) =>
  updatedAt > 0 && Date.now() - updatedAt < AVAILABILITY_STALE_TIME;

interface PeriodAvailabilityOptions {
  core: RentalDateCoreState;
  rules: RentalPeriodRules;
  /** The first month the calendar shows, and how many it shows. */
  month: Date;
  months: number;
  productId?: string;
  supplied?: SuppliedPeriodAvailability;
  /** Commits a period the store has confirmed. */
  onConfirm: (period: RentalPeriodValue) => void;
}

/**
 * What the store says of a draft, and "Valider" acting on its word: which
 * days of the shown months would give a period it cannot book, and whether
 * the chosen period can be booked. Both checks run beside the calendar, never
 * in its way. Only a fresh answer for the very period chosen confirms it: not
 * a late one for an earlier period, not one waiting for the network, not one
 * older than its stale time, which is asked again first.
 */
export const usePeriodAvailability = ({
  core,
  rules,
  month,
  months,
  productId,
  supplied,
  onConfirm,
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

  const asking = live && core.canSubmit;
  const product = availability.data?.products.find((entry) => entry.productId === productId);
  const periodAvailable =
    Boolean(product) &&
    product?.availableQuantity !== 0 &&
    availability.data?.businessHoursValidation?.valid !== false &&
    availability.data?.advanceNoticeValidation?.valid !== false;
  // Being asked, or waiting for the network to ask (offline, the query pauses).
  const isCheckingPeriod = asking && availability.fetchStatus !== "idle";
  // The store's last word on the period, nothing else on its way.
  const answered = asking && availability.fetchStatus === "idle" && availability.isSuccess;
  const isOutdated = answered && availability.isStale;
  const canSubmit = supplied
    ? Boolean(core.canSubmit && core.period && supplied.isPeriodAvailable(core.period))
    : core.canSubmit && (!live || (answered && !availability.isStale && periodAvailable));
  const calendarFailed = live && calendar.isError && calendar.fetchStatus === "idle";
  const periodFailed = asking && availability.isError && availability.fetchStatus === "idle";

  // The period "Valider" was tapped for before the store's word on it, and
  // the answer there was then: only a newer one, fresh by the clock, commits
  // it. Only that very period: a tap on the calendar meanwhile makes another.
  const [pending, setPending] = useState<{ period: RentalPeriodValue; after: number } | null>(null);
  const confirming = pending?.period === core.period ? pending : null;
  const awaiting = isCheckingPeriod || isOutdated;
  const commit = useEffectEvent((period: RentalPeriodValue) => onConfirm(period));
  useEffect(() => {
    if (!confirming || awaiting) return;
    const renewed = !live || availability.dataUpdatedAt > confirming.after;
    // Still the old answer, its new question not yet rendered: wait for it.
    if (!renewed && !availability.isError) return;
    setPending(null);
    if (renewed && canSubmit && (!live || isFreshAnswer(availability.dataUpdatedAt))) {
      commit(confirming.period);
    }
  }, [confirming, awaiting, live, availability.dataUpdatedAt, availability.isError, canSubmit]);

  const canConfirm = canSubmit || isCheckingPeriod || (isOutdated && periodAvailable);
  const confirm = () => {
    const range = core.buildFinalRange();
    if (!range || !canConfirm) return;
    if (canSubmit && (!live || isFreshAnswer(availability.dataUpdatedAt))) {
      onConfirm(range);
      return;
    }
    // Asked again unless a question is already on its way.
    if (!isCheckingPeriod) void availability.refetch();
    setPending({ period: range, after: availability.dataUpdatedAt });
  };

  return {
    isDayUnavailable:
      supplied?.isDayUnavailable ??
      (live ? (day: Date) => unavailableDays.has(format(day, "yyyy-MM-dd")) : undefined),
    /** The shown days or the chosen period are being checked, or wait for the network. */
    isChecking: live && (calendar.fetchStatus !== "idle" || isCheckingPeriod),
    failed: calendarFailed || periodFailed,
    /** The store's word, even an old one: the period cannot be booked. */
    unavailable: supplied ? core.canSubmit && !canSubmit : answered && !periodAvailable,
    /** Asks again only what failed. */
    retry: () => {
      if (calendarFailed) void calendar.refetch();
      if (periodFailed) void availability.refetch();
    },
    /** "Valider" takes the tap: the period is free, or the store's word is on its way. */
    canConfirm,
    /** "Valider" was tapped and waits for the store's word on this period. */
    confirming: confirming !== null,
    confirm,
  };
};
