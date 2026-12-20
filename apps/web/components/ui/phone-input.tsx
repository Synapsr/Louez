"use client";

import * as React from "react";

import { GlobeIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  Combobox,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
  ComboboxTrigger,
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@louez/ui";
import { CountryFlag } from "@louez/ui/icons/flags";

import {
  type CountryPhoneOption,
  formatPhoneInput,
  getCountriesSortedForDisplay,
  getCountryPhoneData,
  getDefaultPhoneCountry,
  getPhoneInputCountry,
  normalizePhoneNumber,
  parsePhoneInput,
} from "@/lib/sms/phone";

const getPhoneCountryPrefix = (country: string) => `+${getCountryPhoneData(country).code}`;

export interface PhoneInputProps extends Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "onChange" | "value"
> {
  value?: string;
  onChange?: (value: string) => void;
  /** ISO-2 country selected while no number is typed; the platform's default when left out. */
  defaultCountry?: string;
}

/**
 * PhoneInput: one field, the country's flag inside it before the number
 *
 * Features:
 * - Searchable country combobox for all libphonenumber-js supported countries
 * - Auto-formats national and international numbers
 * - Outputs E.164 format (+33612345678)
 * - Handles various input formats (0612..., +33612..., 0033612...)
 */
const PhoneInput = React.forwardRef<HTMLInputElement, PhoneInputProps>(
  ({ className, value = "", onChange, defaultCountry, disabled, ...props }, ref) => {
    const t = useTranslations("common.phoneInput");
    const countries = React.useMemo(() => getCountriesSortedForDisplay(), []);
    const initialParsed = React.useMemo(
      () => parsePhoneInput(value, defaultCountry),
      [defaultCountry, value],
    );

    const [selectedCountry, setSelectedCountry] = React.useState<string | null>(
      initialParsed.country,
    );
    const [inputValue, setInputValue] = React.useState(
      initialParsed.displayValue || getPhoneCountryPrefix(initialParsed.country),
    );

    // The last value this field emitted, and the default country it last synced.
    const emittedValue = React.useRef<string | null>(null);
    const syncedDefaultCountry = React.useRef(defaultCountry);

    // Update internal state when value or defaultCountry changes externally.
    // While no number is typed, keep the default country selected so the field
    // stays aligned with the country and currency defaults from the form.
    React.useEffect(() => {
      const defaultCountryChanged = syncedDefaultCountry.current !== defaultCountry;
      syncedDefaultCountry.current = defaultCountry;
      // The field's own change coming back: the picked country stands, even
      // while the number is too short to tell its country, or erased.
      if (!defaultCountryChanged && value === emittedValue.current) return;

      const parsed = parsePhoneInput(value, defaultCountry);
      if (value.trim()) {
        setSelectedCountry(parsed.country);
      } else {
        setSelectedCountry(getDefaultPhoneCountry(defaultCountry));
      }
      setInputValue(parsed.displayValue || getPhoneCountryPrefix(parsed.country));
    }, [defaultCountry, value]);

    const selectedOption = React.useMemo(
      () => countries.find((country) => country.iso === selectedCountry) ?? null,
      [countries, selectedCountry],
    );

    // Build E.164 formatted number and call onChange
    const emitChange = React.useCallback(
      (country: string, national: string) => {
        const rawPhone = national.trim();
        const nextValue =
          !rawPhone || rawPhone === getPhoneCountryPrefix(country)
            ? ""
            : (normalizePhoneNumber(rawPhone, country) ?? rawPhone);

        emittedValue.current = nextValue;
        onChange?.(nextValue);
      },
      [onChange],
    );

    const handleCountryChange = (option: CountryPhoneOption | null) => {
      if (option === null) return;
      const country = getDefaultPhoneCountry(option.iso);
      const parsedInput = parsePhoneInput(inputValue, selectedCountry ?? defaultCountry);
      const nationalNumber = parsedInput.nationalNumber.startsWith("+")
        ? ""
        : parsedInput.nationalNumber;
      const nextInputValue = nationalNumber
        ? formatPhoneInput(`+${option.code}${nationalNumber}`, country)
        : getPhoneCountryPrefix(country);

      setSelectedCountry(country);
      setInputValue(nextInputValue);
      emitChange(country, nextInputValue);
    };

    const handleNumberChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const input = e.target.value;
      const fallbackCountry = selectedCountry ?? defaultCountry;
      const formatted = formatPhoneInput(input, fallbackCountry);
      const nextCountry = input.trim()
        ? getPhoneInputCountry(input, fallbackCountry)
        : getDefaultPhoneCountry(fallbackCountry);
      const nextInputValue = formatted || getPhoneCountryPrefix(nextCountry);

      setSelectedCountry(nextCountry);
      setInputValue(nextInputValue);
      emitChange(nextCountry ?? fallbackCountry, nextInputValue);
    };

    // One field: the country's flag sits inside the number's box, as its
    // leading addon, so the prefix and the number read as a single value.
    return (
      <InputGroup className={className}>
        <Combobox
          items={countries}
          value={selectedOption}
          onValueChange={handleCountryChange}
          itemToStringLabel={(item) => (item ? `${item.name} +${item.code}` : "")}
          isItemEqualToValue={(a, b) => a?.iso === b?.iso}
          disabled={disabled}
        >
          {/* The flag alone, tight against the number: the whole field reads
              as one value, and the flag is the way to change the country. Its
              hover pill fills the field's height with the same xs inset on top,
              bottom and start, its round end concentric with the field's. */}
          <InputGroupAddon className="!ml-zero !pl-(--space-xs) pe-s">
            <ComboboxTrigger
              aria-label={selectedOption?.name ?? t("selectCountry")}
              render={
                <InputGroupButton className="h-full corner-full px-s in-[.theme-lagon]:px-s font-regular" />
              }
            >
              {selectedOption ? (
                <CountryFlag
                  country={selectedOption.iso}
                  countryName={selectedOption.name}
                  className="h-3.5 w-5 shrink-0 [&_img]:size-full [&_svg]:size-full"
                />
              ) : (
                <GlobeIcon className="text-muted-foreground" />
              )}
            </ComboboxTrigger>
          </InputGroupAddon>
          <ComboboxPopup>
            <div className="edge-b-s p-s">
              <ComboboxInput showTrigger={false} size="sm" placeholder={t("searchCountry")} />
            </div>
            <ComboboxEmpty>{t("noResults")}</ComboboxEmpty>
            <ComboboxList>
              {(country: CountryPhoneOption) => (
                <ComboboxItem key={country.iso} value={country}>
                  <span className="flex items-center gap-m">
                    <CountryFlag
                      country={country.iso}
                      countryName={country.name}
                      className="h-4 w-6 shrink-0 [&_img]:size-full [&_svg]:size-full"
                    />
                    <span className="truncate">{country.name}</span>
                    <span className="text-muted-foreground ml-auto">+{country.code}</span>
                  </span>
                </ComboboxItem>
              )}
            </ComboboxList>
          </ComboboxPopup>
        </Combobox>
        <InputGroupInput
          ref={ref}
          type="tel"
          inputMode="tel"
          value={inputValue}
          onChange={handleNumberChange}
          disabled={disabled}
          {...props}
        />
      </InputGroup>
    );
  },
);
PhoneInput.displayName = "PhoneInput";

export { PhoneInput };
