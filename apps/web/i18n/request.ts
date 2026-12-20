import { getRequestConfig } from "next-intl/server";
import { cookies, headers } from "next/headers";

import { DEMO_LOCALE_HEADER } from "@/lib/landing-demos/policy";
import { getStoreBySlug } from "@/lib/storefront/get-store-by-slug";

import { AUTH_LOCALE_HEADER, type Locale, defaultLocale, isLocale } from "./config";

/** The first supported language the browser asks for, or null when it names none. */
function getPreferredLocaleFromHeader(acceptLanguage: string | null): Locale | null {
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

/**
 * The fallback language the store owner chose for the storefront, when the
 * request is one. The proxy names the store in `x-store-slug` for every
 * storefront rewrite; the read is React-cached and shared with the layout.
 */
async function getStoreDefaultLocale(headerStore: Headers): Promise<Locale | null> {
  const slug = headerStore.get("x-store-slug");
  if (!slug) return null;

  const store = await getStoreBySlug(slug);
  const locale = store?.settings?.locale;
  return isLocale(locale) ? locale : null;
}

/**
 * The proxy gives /login and /signup either the site's language or "browser",
 * so neither path consults or changes a previous visitor's preference. A demo
 * only overrides that preference for a valid link. Elsewhere the cookie wins,
 * followed by the browser, the storefront's language and the app default.
 */
export default getRequestConfig(async () => {
  const [cookieStore, headerStore] = await Promise.all([cookies(), headers()]);
  const preference =
    headerStore.get(AUTH_LOCALE_HEADER) ??
    headerStore.get(DEMO_LOCALE_HEADER) ??
    cookieStore.get("NEXT_LOCALE")?.value;

  const locale = isLocale(preference)
    ? preference
    : (getPreferredLocaleFromHeader(headerStore.get("Accept-Language")) ??
      (await getStoreDefaultLocale(headerStore)) ??
      defaultLocale);

  return {
    locale,
    messages: (await import(`@/messages/${locale}.json`)).default,
  };
});
