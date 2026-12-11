"use client";

import { useMemo } from "react";

import { useLocale } from "next-intl";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@louez/ui";
import {
  Field,
  FieldControl,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@louez/ui/components/field";
import { CountryFlag } from "@louez/ui/icons/flags";

import { getCountriesSortedByName, getCountryName, type Country } from "@louez/utils/countries";

import { getFieldError, useFieldContext } from "@/hooks/form/form-context";

interface FormCountrySelectProps {
  label?: string;
  description?: string;
  placeholder?: string;
  locale?: string;
  countries?: readonly Country[];
  onValueChange?: (countryCode: string) => void;
}

export const FormCountrySelect = ({
  label,
  description,
  placeholder,
  locale: localeOverride,
  countries,
  onValueChange,
}: FormCountrySelectProps) => {
  const field = useFieldContext<string>();
  const activeLocale = useLocale();
  const locale = localeOverride ?? activeLocale;
  const errors = field.state.meta.errors;
  const error = errors[0];
  const sortedCountries = useMemo(
    () =>
      countries
        ? [...countries].sort((firstCountry, secondCountry) =>
            getCountryName(firstCountry.code, locale).localeCompare(
              getCountryName(secondCountry.code, locale),
              locale,
            ),
          )
        : getCountriesSortedByName(locale),
    [countries, locale],
  );
  const selectedCountry = sortedCountries.find((country) => country.code === field.state.value);
  const selectedCountryName = selectedCountry
    ? getCountryName(selectedCountry.code, locale)
    : undefined;

  const handleValueChange = (countryCode: string | null) => {
    if (countryCode === null) return;

    field.handleChange(countryCode);
    onValueChange?.(countryCode);
  };

  return (
    <Field id={field.name} invalid={errors.length > 0} className="grid content-start gap-m">
      {label && <FieldLabel>{label}</FieldLabel>}
      <Select value={field.state.value || null} onValueChange={handleValueChange}>
        <FieldControl
          render={
            <SelectTrigger>
              <SelectValue placeholder={placeholder}>
                {selectedCountry && selectedCountryName && (
                  <span className="inline-flex items-center gap-m">
                    <CountryFlag
                      country={selectedCountry.code}
                      countryName={selectedCountryName}
                      className="h-4 w-6 shrink-0 corner-s [&_img]:size-full [&_svg]:size-full"
                    />
                    <span>{selectedCountryName}</span>
                  </span>
                )}
              </SelectValue>
            </SelectTrigger>
          }
        />
        <SelectContent>
          {sortedCountries.map((country) => {
            const countryName = getCountryName(country.code, locale);

            return (
              <SelectItem key={country.code} value={country.code} label={countryName}>
                <span className="sr-only">{countryName}</span>
                <span aria-hidden className="inline-flex items-center gap-m">
                  <CountryFlag
                    country={country.code}
                    countryName={countryName}
                    className="h-auto w-6 "
                  />
                  <span>{countryName}</span>
                </span>
              </SelectItem>
            );
          })}
        </SelectContent>
      </Select>
      {description && <FieldDescription>{description}</FieldDescription>}
      <FieldError>{error ? getFieldError(error) : null}</FieldError>
    </Field>
  );
};
