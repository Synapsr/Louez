import { isSupportedLocale, type SupportedLocale } from "@louez/types";

/** The dashboard's own privacy policy page, `app/(legal)/privacy`. */
export const DASHBOARD_PRIVACY_PATH = "/privacy";

const SITE_URL = "https://louez.io";

/**
 * louez.io's privacy policy by language, as the site routes it (Louez-Website
 * src/i18n/pathnames.ts, `/legal/politique-confidentialite`). The site has the
 * thirteen languages of the app.
 */
const SITE_PRIVACY_POLICY_PATHS: Record<SupportedLocale, string> = {
  fr: "/legal/politique-confidentialite",
  en: "/legal/privacy-policy",
  it: "/legal/politica-privacy",
  nl: "/legal/privacybeleid",
  pt: "/legal/politica-privacidade",
  de: "/legal/datenschutz",
  es: "/legal/politica-privacidad",
  pl: "/legal/polityka-prywatnosci",
  zh: "/legal/privacy-policy",
  ja: "/legal/privacy-policy",
  ru: "/legal/privacy-policy",
  id: "/legal/privacy-policy",
  ko: "/legal/privacy-policy",
};

/** The site's own default language, for a visitor whose language it cannot tell. */
const SITE_FALLBACK_LOCALE = "en" satisfies SupportedLocale;

/**
 * Louez Cloud's privacy policy, on louez.io, in the given language, or in
 * English when the language is not one of the site's.
 */
export function louezPrivacyPolicyUrl(locale: string | null | undefined): string {
  const siteLocale = isSupportedLocale(locale) ? locale : SITE_FALLBACK_LOCALE;
  return `${SITE_URL}/${siteLocale}${SITE_PRIVACY_POLICY_PATHS[siteLocale]}`;
}

/**
 * Where a link to the privacy policy goes. Louez Cloud has one policy, the
 * site's: a link goes there directly, so the Louez app opens it in its in-app
 * browser instead of loading a redirect in the dashboard's WebView. A
 * standalone instance keeps its own page.
 */
export function privacyPolicyHref({
  standalone,
  locale,
}: {
  standalone: boolean;
  locale: string;
}): string {
  return standalone ? DASHBOARD_PRIVACY_PATH : louezPrivacyPolicyUrl(locale);
}

/** The dashboard's privacy page, with or without a trailing slash (Next serves both). */
export function isDashboardPrivacyPath(pathname: string): boolean {
  return pathname === DASHBOARD_PRIVACY_PATH || pathname === `${DASHBOARD_PRIVACY_PATH}/`;
}
