"use client";

import type { ReactNode } from "react";

import { useControlsDisabled } from "@louez/ui";

import { useTranslations } from "next-intl";

import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@louez/ui";
import { Slider } from "@louez/ui";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@louez/ui";

import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";
import { getFieldError } from "@/hooks/form/form-context";

import type { DurationUnit, StoreSettingsUnitsState } from "../hooks/use-store-settings-units";

const FieldError = ({ errors }: { errors: unknown[] }): ReactNode =>
  errors.length > 0 ? <p className="text-destructive text-sm">{getFieldError(errors[0])}</p> : null;

interface StoreSettingsRentalRulesSectionProps {
  form: any;
  stripeChargesEnabled: boolean;
  reservationMode: "payment" | "request";
  onStripeRequired: () => void;
  units: StoreSettingsUnitsState;
}

export function StoreSettingsRentalRulesSection({
  form,
  stripeChargesEnabled,
  reservationMode,
  onStripeRequired,
  units,
}: StoreSettingsRentalRulesSectionProps) {
  const controlsDisabled = useControlsDisabled();
  const t = useTranslations("dashboard.settings");
  const tCommon = useTranslations("common");

  const handleMinutesInputChange = (
    rawValue: string,
    currentUnit: DurationUnit,
    onChange: (value: number) => void,
  ) => {
    if (rawValue === "") {
      onChange(0);
      return;
    }

    const parsed = parseInt(rawValue);
    if (!isNaN(parsed)) {
      onChange(units.fromDisplayValue(parsed, currentUnit));
    }
  };

  /** A number with its unit (hours or days), for the durations below. */
  const renderDurationControl = (
    field: any,
    unit: DurationUnit,
    setUnit: (unit: DurationUnit) => void,
    label: string,
  ) => (
    <div className="border-input dark:bg-input/30 has-[:focus]:border-ring has-[:focus]:ring-ring/50 flex h-9 rounded-lg border bg-transparent shadow-xs has-[:focus]:ring-[3px]">
      <input
        id={field.name}
        disabled={controlsDisabled}
        type="number"
        min={0}
        step={1}
        className="min-w-0 flex-1 [appearance:textfield] rounded-l-lg bg-transparent px-3 text-base outline-none sm:text-sm [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        value={units.getDisplayValue(field.state.value, unit) || ""}
        onChange={(event) => handleMinutesInputChange(event.target.value, unit, field.handleChange)}
      />
      <select
        disabled={controlsDisabled}
        aria-label={label}
        className="border-input bg-well text-muted-foreground h-full cursor-pointer rounded-r-lg border-l px-2.5 text-sm outline-none"
        value={unit}
        onChange={(event) => {
          const nextUnit = event.target.value as DurationUnit;
          field.handleChange(units.normalizeForUnitSwitch(field.state.value, nextUnit));
          setUnit(nextUnit);
        }}
      >
        <option value="hours">{tCommon("hourUnit", { count: 2 })}</option>
        <option value="days">{tCommon("dayUnit", { count: 2 })}</option>
      </select>
    </div>
  );

  // One card, no title of its own: the page is already "Règles de réservation".
  // The help that used to sit in "i" tooltips is the rows' description now —
  // a tooltip does not open on a phone.
  return (
    <SettingsSection>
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
            <FieldError errors={field.state.meta.errors} />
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
                <div className="flex items-center gap-3">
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
                  <span className="w-11 shrink-0 text-right text-sm font-medium tabular-nums">
                    {field.state.value}%
                  </span>
                </div>
              }
            />
          )}
        </form.Field>
      )}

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
            <FieldError errors={field.state.meta.errors} />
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
            <FieldError errors={field.state.meta.errors} />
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
              <InputGroup>
                <InputGroupInput
                  id={field.name}
                  type="number"
                  min={0}
                  max={10080}
                  step={1}
                  value={field.state.value || ""}
                  aria-invalid={field.state.meta.errors.length > 0}
                  onChange={(event) => {
                    const value = event.target.value;
                    if (value === "") {
                      field.handleChange(0);
                      return;
                    }

                    const parsed = parseInt(value);
                    if (!Number.isNaN(parsed)) {
                      field.handleChange(Math.max(0, parsed));
                    }
                  }}
                />
                <InputGroupAddon align="inline-end">
                  <InputGroupText>min</InputGroupText>
                </InputGroupAddon>
              </InputGroup>
            }
          >
            <FieldError errors={field.state.meta.errors} />
          </SettingsRow>
        )}
      </form.Field>

      <form.AppField name="requireCustomerAddress">
        {(field: any) => (
          <field.Switch
            variant="row"
            label={t("reservationSettings.requireAddress")}
            description={t("reservationSettings.requireAddressDescription")}
          />
        )}
      </form.AppField>
    </SettingsSection>
  );
}
