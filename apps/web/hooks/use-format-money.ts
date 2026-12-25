"use client";

import { useCallback } from "react";

import { formatCurrency, type FormatCurrencyOptions } from "@louez/utils";

import { useStoreCurrency } from "@/contexts/store-context";
import { useFormatLocale } from "@/hooks/use-format-locale";

export interface FormatMoneyOptions extends FormatCurrencyOptions {
  /** Overrides the store currency for the odd amount held in another one. */
  currency?: string;
}

/**
 * One money formatter for the storefront: store currency + the visitor's
 * format locale (`fr-FR` gives "32,00 €", `en-GB` gives "€32.00").
 *
 * Replaces the bare `formatCurrency(amount, currency)` calls that formatted
 * every price in the currency's home locale whatever the visitor's language.
 */
export const useFormatMoney = () => {
  const storeCurrency = useStoreCurrency();
  const { intl: formatLocale } = useFormatLocale();

  return useCallback(
    (amount: number, { currency = storeCurrency, ...options }: FormatMoneyOptions = {}): string =>
      formatCurrency(amount, currency, formatLocale, options),
    [formatLocale, storeCurrency],
  );
};
