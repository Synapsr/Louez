"use client";

import { useControlsDisabled } from "@louez/ui";

import { useTranslations } from "next-intl";

import {
  InputDuration,
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";
import { ListItem } from "@louez/ui/components/list";
import { Slider } from "@louez/ui";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@louez/ui";

import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";
import { getFieldError } from "@/hooks/form/form-context";

import type { DurationUnit, StoreSettingsUnitsState } from "../hooks/use-store-settings-units";
import { StoreSettingsStockRules } from "./store-settings-stock-rules";

/** The field's first error, for `FieldError` (which renders nothing without one). */
const firstError = (errors: unknown[]) => (errors.length > 0 ? getFieldError(errors[0]) : null);

interface StoreSettingsRentalRulesSectionProps {
  form: any;
  stripeChargesEnabled: boolean;
  reservationMode: "payment" | "request";
  pendingBlocksAvailability: boolean;
  onStripeRequired: () => void;
  units: StoreSettingsUnitsState;
}

export function StoreSettingsRentalRulesSection({
  form,
  stripeChargesEnabled,
  reservationMode,
  pendingBlocksAvailability,
  onStripeRequired,
  units,
}: StoreSettingsRentalRulesSectionProps) {
  const controlsDisabled = useControlsDisabled();
  const t = useTranslations("dashboard.settings");
  const tCommon = useTranslations("common");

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
