"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@louez/ui";
import { Field, FieldControl, FieldError, FieldLabel } from "@louez/ui/components/field";
import { getCountryTimezones } from "@louez/utils/country-timezone";

import { TimezoneLabel } from "@/components/shared/timezone-label";
import { getFieldError, useFieldContext } from "@/hooks/form/form-context";

interface FormTimezoneSelectProps {
  label?: string;
  /** Names the select when its label is drawn by the caller. */
  labelId?: string;
  /** The country whose time zones are offered, its territories' included. */
  country: string;
}

/** The time zone of a store: read when its country has one, chosen when it has several. */
export const FormTimezoneSelect = ({ label, labelId, country }: FormTimezoneSelectProps) => {
  const field = useFieldContext<string>();
  const error = field.state.meta.errors[0];
  const timezones = getCountryTimezones(country, field.state.value);
  const selected = timezones.find(({ timezone }) => timezone === field.state.value);
  const triggerLabelId = labelId ?? (label ? `${field.name}-label` : undefined);

  if (timezones.length === 1 && selected) {
    return (
      <p className="text-body-m">
        <TimezoneLabel {...selected} />
      </p>
    );
  }

  return (
    <Field id={field.name} invalid={Boolean(error)} className="grid content-start gap-m">
      {label && <FieldLabel id={triggerLabelId}>{label}</FieldLabel>}
      <Select
        value={field.state.value || null}
        onValueChange={(timezone) => {
          if (timezone !== null) field.handleChange(timezone);
        }}
      >
        <FieldControl
          render={
            <SelectTrigger aria-labelledby={triggerLabelId}>
              <SelectValue>{selected && <TimezoneLabel {...selected} singleLine />}</SelectValue>
            </SelectTrigger>
          }
        />
        <SelectContent className="max-w-(--available-width)">
          {timezones.map((zone) => (
            <SelectItem key={zone.timezone} value={zone.timezone}>
              <TimezoneLabel {...zone} />
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <FieldError>{error ? getFieldError(error) : null}</FieldError>
    </Field>
  );
};
