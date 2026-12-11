"use client";

import { useMemo } from "react";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@louez/ui";
import {
  Field,
  FieldControl,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@louez/ui/components/field";
import { CountryFlag } from "@louez/ui/icons/flags";

import {
  getCurrenciesSortedByName,
  getCurrencyFlagCountry,
  type Currency,
} from "@/lib/utils/currency";

import { getFieldError, useFieldContext } from "@/hooks/form/form-context";

interface FormCurrencySelectProps {
  label?: string;
  description?: string;
  placeholder?: string;
  currencies?: readonly Currency[];
  /**
   * A currency the store already uses that new stores may no longer pick
   * (one Stripe stopped taking): offered so the form keeps it as it is.
   */
  legacyCurrency?: { code: string; label: string } | null;
  onValueChange?: (currencyCode: string) => void;
}

export const FormCurrencySelect = ({
  label,
  description,
  placeholder,
  currencies,
  legacyCurrency,
  onValueChange,
}: FormCurrencySelectProps) => {
  const field = useFieldContext<string>();
  const errors = field.state.meta.errors;
  const error = errors[0];
  const sortedCurrencies = useMemo(
    () =>
      currencies
        ? [...currencies].sort((firstCurrency, secondCurrency) =>
            firstCurrency.name.localeCompare(secondCurrency.name),
          )
        : getCurrenciesSortedByName(),
    [currencies],
  );
  const selectedCurrency = sortedCurrencies.find((currency) => currency.code === field.state.value);
  const legacy =
    legacyCurrency && !sortedCurrencies.some((currency) => currency.code === legacyCurrency.code)
      ? legacyCurrency
      : null;

  const handleValueChange = (currencyCode: string | null) => {
    if (currencyCode === null) return;

    field.handleChange(currencyCode);
    onValueChange?.(currencyCode);
  };

  return (
    <Field id={field.name} invalid={errors.length > 0} className="grid content-start gap-m">
      {label && <FieldLabel>{label}</FieldLabel>}
      <Select value={field.state.value || null} onValueChange={handleValueChange}>
        <FieldControl
          render={
            <SelectTrigger>
              <SelectValue placeholder={placeholder}>
                {selectedCurrency && (
                  <span className="inline-flex items-center gap-m">
                    <CountryFlag
                      country={getCurrencyFlagCountry(selectedCurrency)}
                      countryName={selectedCurrency.name}
                      className="h-4 w-6 shrink-0 [&_img]:size-full [&_svg]:size-full"
                    />
                    <span>{selectedCurrency.code}</span>
                  </span>
                )}
                {!selectedCurrency && legacy && field.state.value === legacy.code && (
                  <span>{legacy.code}</span>
                )}
              </SelectValue>
            </SelectTrigger>
          }
        />
        <SelectContent>
          {legacy && (
            <SelectItem value={legacy.code} label={legacy.label} className="min-h-14 py-m">
              <span className="grid">
                <span className="text-body-s font-medium">{legacy.code}</span>
                <span className="text-body-xs text-muted-foreground">{legacy.label}</span>
              </span>
            </SelectItem>
          )}
          {sortedCurrencies.map((currency) => (
            <SelectItem
              key={currency.code}
              value={currency.code}
              label={`${currency.code} ${currency.name}`}
              className="min-h-14 py-m"
            >
              <span className="sr-only">
                {currency.code} {currency.name}
              </span>
              <span aria-hidden className="flex items-center gap-m">
                <CountryFlag
                  country={getCurrencyFlagCountry(currency)}
                  countryName={currency.name}
                  className="h-auto w-9 shrink-0 corner-s [&_img]:size-full [&_svg]:size-full"
                />
                <span className="grid">
                  <span className=" text-body-s font-medium">{currency.code}</span>
                  <span className="text-body-xs text-muted-foreground">{currency.name}</span>
                </span>
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {description && <FieldDescription>{description}</FieldDescription>}
      <FieldError>{error ? getFieldError(error) : null}</FieldError>
    </Field>
  );
};
