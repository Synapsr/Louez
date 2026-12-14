"use client";

import { format } from "date-fns";
import { useTranslations } from "next-intl";

import { Label } from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";

import { ReservationDatePickerControl } from "@/components/form/form-reservation-date-picker";
import { getAgeFromBirthDate } from "@/lib/customers/util.customer-age";

interface CustomerBirthDateInputProps {
  id: string;
  /** ISO `yyyy-MM-dd`, "" when blank. */
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  required: boolean;
  /** Already-translated message when the form refused the value. */
  error?: string;
}

// A typed date ("12/03/1985") or one picked in the calendar, whose menus reach back to 1900.
const BIRTH_CALENDAR_BOUNDS = { startMonth: new Date(1900, 0, 1), endMonth: new Date() };

/** The `yyyy-MM-dd` day as a local date, at noon so no time zone moves it. */
const toPickerDate = (value: string): Date | undefined => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12) : undefined;
};

/** The birth date on the team's forms, typed or picked in a calendar, with the age it gives next to it. */
export const CustomerBirthDateInput = ({
  id,
  value,
  onChange,
  onBlur,
  required,
  error,
}: CustomerBirthDateInputProps) => {
  const t = useTranslations("dashboard.customers.form");
  const tPicker = useTranslations("common.dateTimePicker");
  const age = getAgeFromBirthDate(value);
  const today = new Date();

  return (
    <div className="flex min-w-0 flex-col gap-m">
      <Label htmlFor={id} data-error={Boolean(error)}>
        {required ? `${t("birthDate")} *` : t("birthDate")}
      </Label>
      <div className="flex items-center gap-l">
        <ReservationDatePickerControl
          id={id}
          value={toPickerDate(value)}
          onChange={(date) => {
            onChange(date ? format(date, "yyyy-MM-dd") : "");
            onBlur?.();
          }}
          showTime={false}
          placeholder={tPicker("chooseDate")}
          disabledDates={(date) => date > today}
          // Years away: the calendar's menus reach back to 1900.
          calendarBounds={BIRTH_CALENDAR_BOUNDS}
          className="min-w-0 flex-1"
        />
        {age !== null && (
          <span className="text-muted-foreground shrink-0 text-body-m">
            {t("ageYears", { age })}
          </span>
        )}
      </div>
      <FieldError>{error}</FieldError>
    </div>
  );
};
