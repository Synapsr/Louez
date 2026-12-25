"use client";

import type { SeasonalCalendarPricing } from "@/lib/utils/util.storefront-seasonal-pricing";

import { useState } from "react";
import { ArrowRightIcon, GlobeIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button, PopoverTrigger } from "@louez/ui";
import { useDialogDrawerMediaQuery } from "@louez/ui/hooks/use-dialog-mode";
import { FieldError } from "@louez/ui/components/field";
import { cn } from "@louez/utils";

import { useBrowserTimezoneCity } from "@/hooks/use-browser-timezone-city";
import {
  validateRentalPeriodSelection,
  type RentalPeriodRules,
} from "@/lib/utils/util.rental-period";

import type { RentalPeriodField, RentalPeriodValue } from "./core/types";
import { DateTimeField } from "./date-time-field";
import { PeriodChip } from "./period-chip";
import { PeriodPopover } from "./period-popover";
import { PeriodSheet } from "./period-sheet";
import { usePeriodIssueMessage } from "./use-period-issue-message";

export type RentalPeriodPickerLayout = "inline" | "compact" | "sheet";

export interface RentalPeriodPickerProps {
  /**
   * `inline`: two fields and a CTA (hero, product page);
   * `compact`: a chip (catalog, header);
   * `sheet`: a controlled modal with no trigger (checkout).
   */
  layout: RentalPeriodPickerLayout;
  /** The committed period; the editor drafts from it. */
  value: RentalPeriodValue | null;
  seasonalPricing?: SeasonalCalendarPricing;
  /** Called when the customer taps "Valider". */
  onChange: (period: RentalPeriodValue) => void;
  /**
   * `inline` only: the CTA under the fields. With a valid period it fires;
   * without one it opens the picker, so it is never disabled.
   */
  onSubmit?: (period: RentalPeriodValue) => void;
  submitLabel?: string;
  rules: RentalPeriodRules;
  /** Extra calendar floor for callers that only know a minimum date. */
  minDate?: Date;
  /**
   * The one product the period is for (its page): the calendar strikes the
   * days it cannot be booked on, and "Valider" waits for its stock.
   */
  productId?: string;
  /** `sheet` only: controlled visibility. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  title?: string;
  showTimezoneNotice?: boolean;
  className?: string;
}

const fieldsRowClassName = "grid w-full grid-cols-2 gap-m sm:gap-l";
const fieldTriggerClassName =
  "min-w-0 corner-m text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * The one period picker of the storefront. A bottom sheet under `sm`, a
 * popover above, the same editor inside; the layout only decides what the
 * customer taps to open it.
 */
export const RentalPeriodPicker = ({
  layout,
  value,
  seasonalPricing,
  onChange,
  onSubmit,
  submitLabel,
  rules,
  minDate,
  productId,
  open: openProp,
  onOpenChange,
  title,
  showTimezoneNotice = false,
  className,
}: RentalPeriodPickerProps) => {
  const t = useTranslations("storefront.dateSelection");
  const isPhone = useDialogDrawerMediaQuery();
  const issueMessage = usePeriodIssueMessage();
  const timezoneCity = useBrowserTimezoneCity(showTimezoneNotice ? rules.timezone : undefined);
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const [initialField, setInitialField] = useState<RentalPeriodField>();

  const open = openProp ?? uncontrolledOpen;
  const setOpen = (next: boolean) => {
    setUncontrolledOpen(next);
    onOpenChange?.(next);
  };

  const validation = validateRentalPeriodSelection({
    start: value?.start,
    end: value?.end,
    rules,
  });
  const committedMessage = value ? issueMessage(validation) : null;

  const handleSubmit = () => {
    if (validation.ok && value && onSubmit) {
      onSubmit(value);
      return;
    }
    setInitialField(undefined);
    setOpen(true);
  };

  const sheet = (
    <PeriodSheet
      seasonalPricing={seasonalPricing}
      open={open}
      onOpenChange={setOpen}
      value={value}
      initialField={initialField}
      rules={rules}
      minDate={minDate}
      title={title}
      productId={productId}
      onApply={onChange}
    />
  );

  if (layout === "sheet") {
    return sheet;
  }

  const fields = (["start", "end"] satisfies RentalPeriodField[]).map((field) => {
    const content = (
      <DateTimeField
        label={t(field === "start" ? "startLabel" : "endLabel")}
        value={value?.[field]}
        placeholder={t(field === "start" ? "startDate" : "endDate")}
        timezone={rules.timezone}
      />
    );
    if (isPhone) {
      return (
        <button
          key={field}
          data-period-field={field}
          type="button"
          className={fieldTriggerClassName}
          onClick={() => {
            setInitialField(field);
            setOpen(true);
          }}
        >
          {content}
        </button>
      );
    }
    return (
      <PopoverTrigger
        key={field}
        data-period-field={field}
        className={fieldTriggerClassName}
        onClick={() => setInitialField(field)}
      >
        {content}
      </PopoverTrigger>
    );
  });

  const cta = onSubmit ? (
    <Button size="xl" className="h-12 w-full lg:h-10" onClick={handleSubmit}>
      {submitLabel ?? t("viewAvailability")}
      <ArrowRightIcon data-icon="end" aria-hidden />
    </Button>
  ) : null;

  const timezoneNotice = timezoneCity ? (
    <p className="flex items-center justify-center gap-s text-body-s text-muted-foreground">
      <GlobeIcon className="size-3.5 shrink-0" aria-hidden />
      {t("timezoneNotice", { city: timezoneCity })}
    </p>
  ) : null;

  if (layout === "compact") {
    if (isPhone) {
      return (
        <>
          <PeriodChip
            period={value}
            timezone={rules.timezone}
            className={className}
            onClick={() => setOpen(true)}
          />
          {sheet}
        </>
      );
    }
    return (
      <PeriodPopover
        seasonalPricing={seasonalPricing}
        open={open}
        onOpenChange={setOpen}
        value={value}
        rules={rules}
        minDate={minDate}
        productId={productId}
        onApply={onChange}
      >
        <PeriodChip
          period={value}
          timezone={rules.timezone}
          className={className}
          render={<PopoverTrigger />}
          nativeButton
        />
      </PeriodPopover>
    );
  }

  return (
    <div className={cn("flex flex-col gap-l", className)}>
      {isPhone ? (
        <>
          <div className={fieldsRowClassName}>{fields}</div>
          {sheet}
        </>
      ) : (
        <PeriodPopover
          seasonalPricing={seasonalPricing}
          open={open}
          onOpenChange={setOpen}
          value={value}
          initialField={initialField}
          rules={rules}
          minDate={minDate}
          productId={productId}
          onApply={onChange}
        >
          <div className={fieldsRowClassName}>{fields}</div>
        </PeriodPopover>
      )}
      {committedMessage ? (
        <FieldError role="status" className="text-body-s">
          {committedMessage}
        </FieldError>
      ) : null}
      {cta}
      {timezoneNotice}
    </div>
  );
};
