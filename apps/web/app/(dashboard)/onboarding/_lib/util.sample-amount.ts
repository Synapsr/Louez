import { type SupportedCurrencyCode, isSupportedCurrency } from "@louez/utils";

/**
 * Roughly how many units of each currency make a euro, rounded so that a sample
 * amount stays a price a shop would print. Only for the made-up amounts of the
 * onboarding illustrations: never convert real money with it.
 */
const SAMPLE_UNITS_PER_EURO = {
  EUR: 1,
  GBP: 1,
  CHF: 1,
  SEK: 10,
  NOK: 10,
  DKK: 10,
  PLN: 5,
  CZK: 25,
  HUF: 400,
  RON: 5,
  USD: 1,
  CAD: 1,
  MXN: 20,
  BRL: 5,
  ARS: 1500,
  CLP: 1000,
  COP: 5000,
  AUD: 1,
  NZD: 1,
  JPY: 200,
  CNY: 10,
  INR: 100,
  SGD: 1,
  HKD: 10,
  KRW: 1500,
  TWD: 40,
  THB: 40,
  MYR: 5,
  PHP: 70,
  VND: 30_000,
  AED: 5,
  SAR: 5,
  ILS: 4,
  ZAR: 20,
  MAD: 10,
} satisfies Record<SupportedCurrencyCode, number>;

/** A sample amount thought of in euros, as a believable one in the store's currency. */
export const getSampleAmount = (euros: number, currency: string): number =>
  isSupportedCurrency(currency) ? euros * SAMPLE_UNITS_PER_EURO[currency] : euros;
