"use client";

import { useMemo } from "react";

import { useLocale, useTranslations } from "next-intl";

import {
  Combobox,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
  ComboboxSelectTrigger,
} from "@louez/ui";
import { Field, FieldControl, FieldError, FieldLabel } from "@louez/ui/components/field";
import { SearchIcon } from "@louez/ui/icons";
import { type CountryTimezone, getCountryTimezones } from "@louez/utils/country-timezone";

import { TimezoneLabel } from "@/components/shared/timezone-label";
import { getFieldError, useFieldContext } from "@/hooks/form/form-context";
import { getTimezoneLabelParts, matchesTimezoneSearch } from "@/lib/utils/util.timezone-label";

interface FormTimezoneSelectProps {
  label?: string;
  /** Names the select when its label is drawn by the caller. */
  labelId?: string;
  /** The country whose time zones are offered, its territories' included. */
  country: string;
}

/** The time zone of a store: read when its country has one, searched and chosen when it has several. */
export const FormTimezoneSelect = ({ label, labelId, country }: FormTimezoneSelectProps) => {
  const t = useTranslations("common.timezoneSelect");
  const locale = useLocale();
  const field = useFieldContext<string>();
  const error = field.state.meta.errors[0];
  const timezones = useMemo(
    () => getCountryTimezones(country, field.state.value),
    [country, field.state.value],
  );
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
      <Combobox
        items={timezones}
        value={selected ?? null}
        onValueChange={(zone) => {
          if (zone !== null) field.handleChange(zone.timezone);
        }}
        isItemEqualToValue={(zone, other) => zone.timezone === other.timezone}
        itemToStringLabel={(zone) => getTimezoneLabelParts(zone, locale, new Date()).name}
        filter={(zone, query) => matchesTimezoneSearch(zone, query, locale, new Date())}
        autoHighlight
      >
        <FieldControl
          render={
            <ComboboxSelectTrigger aria-labelledby={triggerLabelId}>
              {selected && <TimezoneLabel {...selected} singleLine />}
            </ComboboxSelectTrigger>
          }
        />
        {/* A width of its own, so that the list does not resize as it is filtered. */}
        <ComboboxPopup className="w-(--anchor-width) sm:w-md" aria-labelledby={triggerLabelId}>
          <div className="edge-b-s p-s">
            <ComboboxInput
              showTrigger={false}
              size="sm"
              startAddon={<SearchIcon />}
              placeholder={t("searchPlaceholder")}
              aria-label={t("searchPlaceholder")}
            />
          </div>
          <ComboboxEmpty>{t("noResults")}</ComboboxEmpty>
          <ComboboxList aria-labelledby={triggerLabelId}>
            {(zone: CountryTimezone) => (
              <ComboboxItem key={zone.timezone} value={zone}>
                <TimezoneLabel {...zone} />
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxPopup>
      </Combobox>
      <FieldError>{error ? getFieldError(error) : null}</FieldError>
    </Field>
  );
};
