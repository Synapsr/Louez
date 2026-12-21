import type { Locale as DateFnsLocale } from "date-fns/locale";
// The date-fns locales, extended by react-day-picker with the calendar's own
// screen-reader labels (« Aller au mois suivant », « Choisir le mois »,
// « …, sélectionné »): passed as is to every <Calendar>, they stop it from
// speaking English on a French page. Formatting is unchanged (audit AA 2026-11-30).
import {
  de,
  deAT,
  enGB,
  enUS,
  es,
  fr,
  it,
  nl,
  pl,
  pt,
  ptBR,
  zhCN,
  ja,
  ru,
  id,
  ko,
} from "react-day-picker/locale";

import { defaultLocale, localeCountries, locales, type Locale } from "@/i18n/config";

export interface ResolvedFormatLocale {
  intl: string;
  dateFns: DateFnsLocale;
}

const canonicalizeLocale = (locale: string | undefined): string | undefined => {
  if (!locale) {
    return undefined;
  }

  try {
    return Intl.getCanonicalLocales(locale)[0];
  } catch {
    return undefined;
  }
};

export const isLocale = (locale: string): locale is Locale =>
  locales.some((supportedLocale) => supportedLocale === locale);

/**
 * The region whose conventions a language is formatted with, where it is not
 * the language's own flag country (`localeCountries`). English and Portuguese
 * read as ICU reads a bare `en` and `pt`, which next-intl's `useFormatter`
 * uses: en-US ("$340.00", "Sun, Jul 4", "2:00 PM") and pt-BR ("R$ 600,00"),
 * the Portuguese the messages are written in. With en-GB here the same page
 * printed "US$3,270.00" in one card and "$340.00" in the next.
 * `NEXT_PUBLIC_FORMAT_LOCALE` (e.g. en-GB) still overrides it per deployment.
 */
const FORMAT_REGIONS: Partial<Record<Locale, string>> = {
  en: "US",
  pt: "BR",
};

const DATE_FNS_BY_LOCALE: Record<Locale, DateFnsLocale> = {
  fr,
  en: enGB,
  it,
  nl,
  pt,
  de,
  es,
  pl,
  zh: zhCN,
  ja,
  ru,
  id,
  ko,
};

const DATE_FNS_BY_REGIONAL_LOCALE: Record<string, DateFnsLocale> = {
  "de-AT": deAT,
  "en-US": enUS,
  "pt-BR": ptBR,
};

export const resolveFormatLocale = (
  locale: string | undefined,
  regionalOverride?: string,
): ResolvedFormatLocale => {
  const canonicalLocale = canonicalizeLocale(locale);
  const requestedLocale = canonicalLocale ? new Intl.Locale(canonicalLocale) : undefined;
  const canonicalOverride = canonicalizeLocale(regionalOverride);
  const overrideLocale = canonicalOverride ? new Intl.Locale(canonicalOverride) : undefined;
  const activeLocale =
    requestedLocale?.language && isLocale(requestedLocale.language)
      ? requestedLocale.language
      : !requestedLocale && overrideLocale?.language && isLocale(overrideLocale.language)
        ? overrideLocale.language
        : defaultLocale;
  const derivedLocale = `${activeLocale}-${FORMAT_REGIONS[activeLocale] ?? localeCountries[activeLocale]}`;
  const matchingRegionalLocale = [canonicalOverride, canonicalLocale].find((candidate) => {
    if (!candidate) {
      return false;
    }

    const parsedLocale = new Intl.Locale(candidate);
    return parsedLocale.region && parsedLocale.language === activeLocale;
  });
  const intl = matchingRegionalLocale ?? derivedLocale;

  return {
    intl,
    dateFns: DATE_FNS_BY_REGIONAL_LOCALE[intl] ?? DATE_FNS_BY_LOCALE[activeLocale],
  };
};
