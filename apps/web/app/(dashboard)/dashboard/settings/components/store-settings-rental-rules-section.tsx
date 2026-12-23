"use client";

import { useState } from "react";

import { useStore } from "@tanstack/react-form";

import { useControlsDisabled } from "@louez/ui";

import { useTranslations } from "next-intl";

import { InputDuration } from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";
import { ListItem } from "@louez/ui/components/list";
import { Slider } from "@louez/ui";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@louez/ui";

import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";
import { getFieldError } from "@/hooks/form/form-context";

import type { DurationUnit, StoreSettingsUnitsState } from "../hooks/use-store-settings-units";
import { StoreSettingsPickupDayUnbilled } from "./store-settings-pickup-day-unbilled";
import { StoreSettingsStockRules } from "./store-settings-stock-rules";

/** The field's first error, for `FieldError` (which renders nothing without one). */
const firstError = (errors: unknown[]) => (errors.length > 0 ? getFieldError(errors[0]) : null);

type BufferUnit = "minutes" | "hours";

/** The buffer is stored in minutes; a whole number of hours shows in hours. */
const initialBufferUnit = (minutes: number): BufferUnit =>
  minutes > 0 && minutes % 60 === 0 ? "hours" : "minutes";

/** The longest buffer the rules accept: one week. */
const MAX_BUFFER_MINUTES = 10080;

interface StoreSettingsBookingSectionProps {
  form: any;
  stripeChargesEnabled: boolean;
  reservationMode: "payment" | "request";
  pendingBlocksAvailability: boolean;
  onStripeRequired: () => void;
}

/**
 * "Booking and payment": how a customer books (payment or request), what they
 * pay up front, and when each kind of reservation takes stock. The help that
 * used to sit in "i" tooltips is the rows' description — a tooltip does not
 * open on a phone.
 */
export function StoreSettingsBookingSection({
  form,
  stripeChargesEnabled,
  reservationMode,
  pendingBlocksAvailability,
  onStripeRequired,
}: StoreSettingsBookingSectionProps) {
  const t = useTranslations("dashboard.settings");

  return (
    <SettingsSection
      title={t("reservationSettings.sections.booking.title")}
      description={t("reservationSettings.sections.booking.description")}
    >
      <form.Field name="reservationMode">
        {(field: any) => (
          <SettingsRow
            label={t("reservationSettings.mode")}
            description={
              field.state.value === "payment"
                ? t("reservationSettings.modePaymentDescription")
                : t("reservationSettings.modeRequestDescription")
            }
            htmlFor={field.name}
            control={
              <Select
                onValueChange={(value) => {
                  if (value === null) return;
                  if (value === "payment" && !stripeChargesEnabled) {
                    onStripeRequired();
                    return;
                  }
                  field.handleChange(value);
                }}
                value={field.state.value}
              >
                <SelectTrigger id={field.name} className="w-full">
                  <SelectValue>
                    {field.state.value === "payment"
                      ? t("reservationSettings.modePayment")
                      : t("reservationSettings.modeRequest")}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="payment" label={t("reservationSettings.modePayment")}>
                    {t("reservationSettings.modePayment")}
                  </SelectItem>
                  <SelectItem value="request" label={t("reservationSettings.modeRequest")}>
                    {t("reservationSettings.modeRequest")}
                  </SelectItem>
                </SelectContent>
              </Select>
            }
          >
            <FieldError>{firstError(field.state.meta.errors)}</FieldError>
          </SettingsRow>
        )}
      </form.Field>

      {reservationMode === "request" && (
        <form.AppField name="pendingBlocksAvailability">
          {(field: any) => (
            <field.Switch
              variant="row"
              label={t("reservationSettings.pendingBlocksAvailability")}
              description={t("reservationSettings.pendingBlocksAvailabilityDescription")}
            />
          )}
        </form.AppField>
      )}

      {reservationMode === "payment" && (
        <form.Field name="onlinePaymentDepositPercentage">
          {(field: any) => (
            <SettingsRow
              label={t("reservationSettings.depositPercentage")}
              labelId={`${field.name}-label`}
              description={
                field.state.value === 100
                  ? t("reservationSettings.depositPercentageFull")
                  : t("reservationSettings.depositPercentagePartial", {
                      percentage: field.state.value,
                    })
              }
              control={
                <div className="flex items-center gap-l">
                  <Slider
                    aria-labelledby={`${field.name}-label`}
                    value={field.state.value}
                    onValueChange={(value) =>
                      field.handleChange(Array.isArray(value) ? value[0] : value)
                    }
                    min={10}
                    max={100}
                    step={5}
                    className="min-w-0 flex-1"
                  />
                  <span className="w-11 shrink-0 text-right text-body-m font-medium tabular-nums">
                    {field.state.value}%
                  </span>
                </div>
              }
            />
          )}
        </form.Field>
      )}

      <ListItem density="none" render={<div />} className="block min-w-0">
        <StoreSettingsStockRules pendingBlocksAvailability={pendingBlocksAvailability} />
      </ListItem>
    </SettingsSection>
  );
}

interface StoreSettingsTimingSectionProps {
  form: any;
  units: StoreSettingsUnitsState;
}

/** "Durations and timing": what can be booked, and how far ahead. */
export function StoreSettingsTimingSection({ form, units }: StoreSettingsTimingSectionProps) {
  const controlsDisabled = useControlsDisabled();
  const t = useTranslations("dashboard.settings");
  const tCommon = useTranslations("common");
  const [bufferUnit, setBufferUnit] = useState<BufferUnit>(() =>
    initialBufferUnit(form.state.values.turnoverBufferMinutes ?? 0),
  );
  // Cancel (or a save) puts the form back to its stored values: the buffer's
  // unit follows the stored figure again, rather than keep the one picked
  // since (30 min must not read as "1 h").
  const isPristine = useStore(form.store, (state) => (state as { isPristine: boolean }).isPristine);
  const bufferMinutes = useStore(
    form.store,
    (state) =>
      (state as { values: { turnoverBufferMinutes?: number } }).values.turnoverBufferMinutes ?? 0,
  );
  const [wasPristine, setWasPristine] = useState(isPristine);
  if (isPristine !== wasPristine) {
    setWasPristine(isPristine);
    if (isPristine) setBufferUnit(initialBufferUnit(bufferMinutes));
  }

  /**
   * A number with its unit (hours or days), for the durations below. Every
   * keystroke reaches the form, so saving (Cmd+S included) keeps the figure
   * being typed.
   */
  const renderDurationControl = (
    field: any,
    unit: DurationUnit,
    setUnit: (unit: DurationUnit) => void,
    label: string,
  ) => (
    <InputDuration<DurationUnit>
      id={field.name}
      commitOn="change"
      className="w-full"
      value={units.getDisplayValue(field.state.value, unit)}
      onValueCommitted={(value) => field.handleChange(units.fromDisplayValue(value, unit))}
      unit={unit}
      onUnitChange={(next) => {
        field.handleChange(units.normalizeForUnitSwitch(field.state.value, next));
        setUnit(next);
      }}
      units={[
        { value: "hours", label: tCommon("hourUnit", { count: 2 }) },
        { value: "days", label: tCommon("dayUnit", { count: 2 }) },
      ]}
      ariaLabel={label}
      unitAriaLabel={label}
      aria-invalid={field.state.meta.errors.length > 0}
      disabled={controlsDisabled}
    />
  );

  return (
    <SettingsSection
      title={t("reservationSettings.sections.timing.title")}
      description={t("reservationSettings.sections.timing.description")}
    >
      <form.Field name="minRentalMinutes">
        {(field: any) => (
          <SettingsRow
            label={t("reservationSettings.minRentalHours")}
            description={t("reservationSettings.minRentalHoursHelp")}
            htmlFor={field.name}
            control={renderDurationControl(
              field,
              units.minDurationUnit,
              units.setMinDurationUnit,
              t("reservationSettings.minRentalHours"),
            )}
          >
            <FieldError>{firstError(field.state.meta.errors)}</FieldError>
          </SettingsRow>
        )}
      </form.Field>

      <form.Field name="advanceNoticeMinutes">
        {(field: any) => (
          <SettingsRow
            label={t("reservationSettings.leadTime")}
            description={t("reservationSettings.leadTimeHelp")}
            htmlFor={field.name}
            control={renderDurationControl(
              field,
              units.advanceNoticeUnit,
              units.setAdvanceNoticeUnit,
              t("reservationSettings.leadTime"),
            )}
          >
            <FieldError>{firstError(field.state.meta.errors)}</FieldError>
          </SettingsRow>
        )}
      </form.Field>

      <form.Field name="turnoverBufferMinutes">
        {(field: any) => (
          <SettingsRow
            label={t("reservationSettings.turnoverBuffer")}
            description={`${t("reservationSettings.turnoverBufferDescription")} ${t("reservationSettings.turnoverBufferHelp")}`}
            htmlFor={field.name}
            control={
              // Minutes or hours, the same control as the durations above
              // (the browser's own up/down arrows were out of place here).
              <InputDuration<BufferUnit>
                id={field.name}
                commitOn="change"
                className="w-full"
                value={
                  bufferUnit === "hours" ? Math.round(field.state.value / 60) : field.state.value
                }
                onValueCommitted={(value) =>
                  field.handleChange(
                    Math.min(MAX_BUFFER_MINUTES, bufferUnit === "hours" ? value * 60 : value),
                  )
                }
                unit={bufferUnit}
                onUnitChange={(next) => {
                  if (next === "hours") {
                    field.handleChange(Math.round(field.state.value / 60) * 60);
                  }
                  setBufferUnit(next);
                }}
                units={[
                  { value: "minutes", label: tCommon("minuteUnit", { count: 2 }) },
                  { value: "hours", label: tCommon("hourUnit", { count: 2 }) },
                ]}
                ariaLabel={t("reservationSettings.turnoverBuffer")}
                unitAriaLabel={t("reservationSettings.turnoverBuffer")}
                aria-invalid={field.state.meta.errors.length > 0}
                disabled={controlsDisabled}
              />
            }
          >
            <FieldError>{firstError(field.state.meta.errors)}</FieldError>
          </SettingsRow>
        )}
      </form.Field>

      <form.Field name="durationRounding">
        {(field: any) => (
          <SettingsRow
            label={t("reservationSettings.durationRounding")}
            description={
              field.state.value === "ceil_day"
                ? t("reservationSettings.durationRoundingCeilDayDescription")
                : t("reservationSettings.durationRoundingExactDescription")
            }
            htmlFor={field.name}
            control={
              <Select
                onValueChange={(value) => {
                  if (value === null) return;
                  field.handleChange(value);
                }}
                value={field.state.value}
              >
                <SelectTrigger id={field.name} className="w-full">
                  <SelectValue>
                    {field.state.value === "ceil_day"
                      ? t("reservationSettings.durationRoundingCeilDay")
                      : t("reservationSettings.durationRoundingExact")}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="exact" label={t("reservationSettings.durationRoundingExact")}>
                    {t("reservationSettings.durationRoundingExact")}
                  </SelectItem>
                  <SelectItem
                    value="ceil_day"
                    label={t("reservationSettings.durationRoundingCeilDay")}
                  >
                    {t("reservationSettings.durationRoundingCeilDay")}
                  </SelectItem>
                </SelectContent>
              </Select>
            }
          />
        )}
      </form.Field>

      <StoreSettingsPickupDayUnbilled form={form} />
    </SettingsSection>
  );
}
