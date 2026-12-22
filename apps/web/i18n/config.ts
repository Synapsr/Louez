import { supportedLocales, isSupportedLocale } from "@louez/types";

export const locales = supportedLocales;
export const defaultLocale = "fr" as const;

export type Locale = (typeof locales)[number];

export const isLocale = isSupportedLocale;

/** The first supported language the browser asks for, or null when it names none. */
export function preferredLocaleFromAcceptLanguage(acceptLanguage: string | null): Locale | null {
  if (!acceptLanguage) return null;

  const languages = acceptLanguage
    .split(",")
    .map((lang) => {
      const [code, quality = "q=1"] = lang.trim().split(";");
      const q = Number(quality.trim().replace(/^q=/i, ""));
      return { code: code.trim().toLowerCase().split("-")[0], q };
    })
    .filter(({ q }) => q > 0 && q <= 1)
    .sort((a, b) => b.q - a.q);

  for (const { code } of languages) {
    if (isLocale(code)) return code;
  }

  return null;
}

/** Set by the proxy only on /login and /signup. "browser" bypasses an old language cookie. */
export const AUTH_LOCALE_HEADER = "x-louez-auth-locale";

export const localeNames: Record<Locale, string> = {
  fr: "Français",
  en: "English",
  it: "Italiano",
  nl: "Nederlands",
  pt: "Português",
  de: "Deutsch",
  es: "Español",
  pl: "Polski",
  zh: "简体中文",
  ja: "日本語",
  ru: "Русский",
  id: "Bahasa Indonesia",
  ko: "한국어",
};

export const localeFlags: Record<Locale, string> = {
  fr: "🇫🇷",
  en: "🇬🇧",
  it: "🇮🇹",
  nl: "🇳🇱",
  pt: "🇵🇹",
  de: "🇩🇪",
  es: "🇪🇸",
  pl: "🇵🇱",
  zh: "🇨🇳",
  ja: "🇯🇵",
  ru: "🇷🇺",
  id: "🇮🇩",
  ko: "🇰🇷",
};

export const localeCountries: Record<Locale, string> = {
  fr: "FR",
  en: "GB",
  it: "IT",
  nl: "NL",
  pt: "PT",
  de: "DE",
  es: "ES",
  pl: "PL",
  zh: "CN",
  ja: "JP",
  ru: "RU",
  id: "ID",
  ko: "KR",
};
