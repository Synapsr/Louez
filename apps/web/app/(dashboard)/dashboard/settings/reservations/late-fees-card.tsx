"use client";

import { useTranslations } from "next-intl";

import {
  PopoverDescription,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";
import { SegmentedControl, SegmentedControlItem } from "@louez/ui/components/segmented-control";
import { getCurrencySymbol } from "@louez/utils";

import { DecimalInput } from "@/components/dashboard/decimal-input";
import { HelpPopover } from "@/components/dashboard/help-popover";
import { SettingsRow } from "@/components/dashboard/settings-section";
import { useStoreCurrency } from "@/contexts/store-context";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useFormatMoney } from "@/hooks/use-format-money";
import { formatGracePeriod } from "@/lib/reservations/util.late-fee-terms";

import {
  LATE_FEE_SETTINGS_METHODS,
  lateFeeDailyExample,
  lateFeeGraceChoices,
  type LateFeeSettingsValue,
} from "./util.late-fee-settings";

/** The bicycle of the help's example, at the rental's own price. */
const EXAMPLE_DAY_PRICE = 20;

interface LateFeesCardProps {
  value: LateFeeSettingsValue;
  onChange: (next: LateFeeSettingsValue) => void;
  /** The amount per day the store must type was refused. */
  amountInvalid: boolean;
}

/**
 * The store's late fees (`StoreSettings.lateFees`), as rows of the booking
 * rules' "During and after the rental" section: off, the rental's own price,
 * or an amount per day. How it is counted, with an example, is in the "?".
 */
export const LateFeesCard = ({ value, onChange, amountInvalid }: LateFeesCardProps) => {
  const t = useTranslations("dashboard.settings.lateFees");
  const tTerms = useTranslations("common.lateFee");
  const currency = useStoreCurrency();
  const money = useFormatMoney();
  const { intl: locale } = useFormatLocale();
  const suffix = getCurrencySymbol(currency);
  const daily = lateFeeDailyExample(value);
  const graceLabel = (minutes: number) =>
    minutes === 0 ? t("noGrace") : formatGracePeriod(minutes, locale);

  return (
    <>
      <SettingsRow
        layout="stack"
        label={tTerms("title")}
        labelId="late-fees-title"
        help={
          <HelpPopover label={tTerms("helpLabel")}>
            {value.method === "fixed_per_day" ? null : (
              <PopoverDescription>
                {t("helpRentalRate")} {t("exampleRentalRate", { price: money(EXAMPLE_DAY_PRICE) })}
              </PopoverDescription>
            )}
            {value.method === "rental_rate" ? null : (
              <PopoverDescription>
                {t("helpDailyAmount")}{" "}
                {daily
                  ? t("exampleDaily", {
                      price: money(value.amount ?? 0),
                      days: daily.days,
                      amount: money(daily.amount),
                    })
                  : null}
              </PopoverDescription>
            )}
            <PopoverDescription>
              {t("helpDecide")} {t("helpExisting")}
            </PopoverDescription>
          </HelpPopover>
        }
        description={t("description")}
        control={
          <SegmentedControl
            aria-labelledby="late-fees-title"
            value={value.method}
            onValueChange={(method) => onChange({ ...value, method })}
            // Each choice as wide as its words: the three fit a phone in every language.
            className="grid w-full auto-cols-auto sm:inline-grid sm:w-auto"
          >
            {LATE_FEE_SETTINGS_METHODS.map((method) => (
              <SegmentedControlItem key={method} value={method} className="max-sm:px-m">
                {t(`methods.${method}`)}
              </SegmentedControlItem>
            ))}
          </SegmentedControl>
        }
      />
      {value.method === "fixed_per_day" ? (
        <SettingsRow
          label={t("amount")}
          htmlFor="late-fee-daily-amount"
          control={
            <DecimalInput
              id="late-fee-daily-amount"
              value={value.amount}
              onChange={(amount) => onChange({ ...value, amount })}
              invalid={amountInvalid}
              suffix={suffix}
              nullable
              placeholder="15"
            />
          }
        >
          {amountInvalid ? <FieldError>{t("amountRequired")}</FieldError> : null}
        </SettingsRow>
      ) : null}
      {value.method === "off" ? null : (
        <>
          <SettingsRow
            label={t("grace")}
            htmlFor="late-fee-grace"
            control={
              <Select
                value={String(value.graceMinutes)}
                onValueChange={(next) => {
                  if (next !== null) onChange({ ...value, graceMinutes: Number(next) });
                }}
              >
                <SelectTrigger id="late-fee-grace" className="w-full">
                  <SelectValue>{graceLabel(value.graceMinutes)}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {lateFeeGraceChoices(value.graceMinutes).map((minutes) => (
                    <SelectItem key={minutes} value={String(minutes)} label={graceLabel(minutes)}>
                      {graceLabel(minutes)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            }
          />
          <SettingsRow
            label={t("cap")}
            htmlFor="late-fee-cap"
            control={
              <DecimalInput
                id="late-fee-cap"
                value={value.cap}
                onChange={(cap) => onChange({ ...value, cap })}
                suffix={suffix}
                nullable
                placeholder={t("noCap")}
              />
            }
          />
        </>
      )}
    </>
  );
};
