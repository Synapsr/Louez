/**
 * The shell speaks the dashboard's language: the `locale` of the last `page`
 * signal, and before any page the phone's own language. Pure (no React
 * Native import) for `node --test`.
 */
import { DASHBOARD_MESSAGES } from "./dashboard-messages";
import { NATIVE_MESSAGES, type NativeMessages } from "./native-messages";

/** The dashboard's languages (apps/web/messages). French is its default. */
export const LOCALES = [
  "fr",
  "en",
  "de",
  "es",
  "it",
  "nl",
  "pl",
  "pt",
  "zh",
  "ja",
  "ru",
  "id",
  "ko",
] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "fr";

const isLocale = (value: string): value is Locale => LOCALES.some((locale) => locale === value);

/** `pt-BR`, `zh_Hant_TW`, `EN` → a dashboard language, or null. */
export function supportedLocale(tag: string | null | undefined): Locale | null {
  if (typeof tag !== "string") return null;
  const language = tag.trim().toLowerCase().split(/[-_]/)[0] ?? "";
  // Indonesian's former code, still sent by some Android versions.
  const normalized = language === "in" ? "id" : language;
  return isLocale(normalized) ? normalized : null;
}

/**
 * The page's language when it said one, else the first of the phone's
 * preferred languages the dashboard speaks, else French.
 */
export function resolveLocale(pageLocale: string | null, deviceLocales: readonly string[]): Locale {
  const fromPage = supportedLocale(pageLocale);
  if (fromPage) return fromPage;
  for (const tag of deviceLocales) {
    const locale = supportedLocale(tag);
    if (locale) return locale;
  }
  return DEFAULT_LOCALE;
}

export type Strings = (typeof DASHBOARD_MESSAGES)[Locale] & NativeMessages;

export function stringsFor(locale: Locale): Strings {
  return { ...DASHBOARD_MESSAGES[locale], ...NATIVE_MESSAGES[locale] };
}
