/**
 * The shell's strings in the dashboard's language (the last page's), or the
 * phone's before any page.
 */
import { getLocales, useLocales } from "expo-localization";

import { shellStore, useShell } from "../shell-store";
import { type Locale, type Strings, resolveLocale, stringsFor } from "./locales";

const tags = (locales: readonly { languageTag: string }[]) =>
  locales.map((locale) => locale.languageTag);

export function currentLocale(): Locale {
  return resolveLocale(shellStore.get().latestPage?.locale ?? null, tags(getLocales()));
}

/** For code outside components (alerts, the notification channel). */
export const currentStrings = (): Strings => stringsFor(currentLocale());

export function useStrings(): Strings {
  const pageLocale = useShell((state) => state.latestPage?.locale ?? null);
  const deviceLocales = useLocales();
  return stringsFor(resolveLocale(pageLocale, tags(deviceLocales)));
}
