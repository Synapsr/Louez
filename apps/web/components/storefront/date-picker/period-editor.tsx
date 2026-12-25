"use client";

import type { SeasonalCalendarPricing } from "@/lib/utils/util.storefront-seasonal-pricing";

import { useEffect, useEffectEvent, useState } from "react";
import { startOfMonth } from "date-fns";

import { useTranslations } from "next-intl";

import { Button, DialogFooter, DialogPanel } from "@louez/ui";
import { LoaderIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

import { type RentalPeriodRules } from "@/lib/utils/util.rental-period";

import type { RentalPeriodField, RentalPeriodValue } from "./core/types";
import { useRentalDateCore } from "./core/use-rental-date-core";
import { PeriodPanel, type PeriodPanelVariant } from "./period-panel";
import { PeriodSummary } from "./period-summary";
import { usePeriodAvailability, type SuppliedPeriodAvailability } from "./use-period-availability";

interface PeriodEditorProps {
  /** The committed period the draft starts from. */
  value: RentalPeriodValue | null;
  seasonalPricing?: SeasonalCalendarPricing;
  initialField?: RentalPeriodField;
  rules: RentalPeriodRules;
  variant: PeriodPanelVariant;
  /** Months side by side; the panel's default per variant when absent. */
  months?: 1 | 2;
  /** Extra calendar floor for callers that only know a minimum date. */
  minDate?: Date;
  onApply: (period: RentalPeriodValue) => void;
  className?: string;
  productId?: string;
  /** A local availability source bypasses both live availability queries. */
  suppliedAvailability?: SuppliedPeriodAvailability;
}

/**
 * Owns the draft (`useRentalDateCore`) for one open surface and commits it
 * with "Valider". Mounted when the surface opens, so every opening starts
 * from the committed value. "Valider" tapped while the period is still being
 * checked commits it as soon as the store confirms it.
 */
export const PeriodEditor = ({
  value,
  seasonalPricing,
  initialField,
  rules,
  variant,
  months,
  minDate,
  onApply,
  className,
  productId,
  suppliedAvailability,
}: PeriodEditorProps) => {
  const t = useTranslations("storefront.dateSelection");
  const core = useRentalDateCore({
    initialStart: value?.start,
    initialEnd: value?.end,
    initialField,
    pricingMode: rules.pricingMode,
    minRentalMinutes: rules.minRentalMinutes ?? 60,
    maxRentalMinutes: rules.maxRentalMinutes,
    businessHours: rules.businessHours,
    advanceNoticeMinutes: rules.advanceNoticeMinutes,
    minDate,
    timezone: rules.timezone,
  });

  const [month, setMonth] = useState(() =>
    startOfMonth((initialField === "end" ? core.endDate : core.startDate) ?? core.minDate),
  );
  const availability = usePeriodAvailability({
    core,
    rules,
    month,
    months: months ?? (variant === "popover" ? 2 : 1),
    productId,
    supplied: suppliedAvailability,
  });

  // The period "Valider" was tapped for while its check was running. Only that
  // very period is committed: a tap on the calendar meanwhile makes another.
  const [confirmFor, setConfirmFor] = useState<RentalPeriodValue | null>(null);
  const confirming = confirmFor === core.period ? confirmFor : null;
  const commit = useEffectEvent((period: RentalPeriodValue) => onApply(period));
  useEffect(() => {
    if (!confirming || availability.isCheckingPeriod) return;
    setConfirmFor(null);
    if (availability.canSubmit) commit(confirming);
  }, [confirming, availability.isCheckingPeriod, availability.canSubmit]);

  const status = availability.failed ? (
    <button type="button" className="underline" onClick={availability.retry}>
      {t("availabilityRetry")}
    </button>
  ) : availability.unavailable ? (
    t("availabilityUnavailable")
  ) : availability.isChecking ? (
    <span className="inline-flex items-center gap-s">
      <LoaderIcon aria-hidden className="size-3.5 motion-safe:animate-spin" />
      {t("availabilityChecking")}
    </span>
  ) : null;
  const availabilityStatus = status ? (
    <div role="status" aria-live="polite" className="text-body-m text-muted-foreground">
      {status}
    </div>
  ) : null;
  const panel = (
    <PeriodPanel
      seasonalPricing={seasonalPricing}
      core={core}
      variant={variant}
      months={months}
      month={month}
      onMonthChange={setMonth}
      isProductUnavailable={availability.isDayUnavailable}
    />
  );

  const handleApply = () => {
    const range = core.buildFinalRange();
    if (!range) return;
    if (availability.canSubmit) onApply(range);
    else if (availability.isCheckingPeriod) setConfirmFor(range);
  };
  const canApply = availability.canSubmit || availability.isCheckingPeriod;

  if (variant === "sheet") {
    return (
      <>
        <DialogPanel className={className}>
          {panel}
          {availabilityStatus}
        </DialogPanel>
        <DialogFooter variant="bare" className="sm:flex-col-reverse sm:items-stretch">
          <Button
            data-demo-target="period-apply"
            size="xl"
            className="w-full"
            onClick={handleApply}
            disabled={!canApply}
            isPending={confirming !== null}
          >
            {t("validate")}
          </Button>
          <PeriodSummary period={core.period} timezone={rules.timezone} />
        </DialogFooter>
      </>
    );
  }

  return (
    <div className={cn("flex flex-col gap-l p-l", className)}>
      {panel}
      {availabilityStatus}
      <div className="flex items-center justify-between gap-l edge-t-s pt-l">
        <PeriodSummary
          period={core.period}
          timezone={rules.timezone}
          className="min-w-0 truncate"
        />
        <Button
          data-demo-target="period-apply"
          onClick={handleApply}
          disabled={!canApply}
          isPending={confirming !== null}
        >
          {t("validate")}
        </Button>
      </div>
    </div>
  );
};
