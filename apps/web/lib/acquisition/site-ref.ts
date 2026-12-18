/**
 * The louez.io page and button a visitor clicked to reach the app (docs/analytics/
 * lifecycle.md, « Page et bouton du site »). The site adds them to every link towards
 * the app: `ref_page` (the site page's path), `ref_cta` (where the button sits:
 * `home_hero`, `pricing_block_usage`, `home_hero_demo`…) and the utm the visitor came
 * to the site with. The proxy keeps them in the app's own cookie (`captureSiteRef`),
 * last click wins, so they survive the sign-up's steps and the Google round trip; the
 * account's creation (lib/auth.ts) and the demo's events read them back.
 *
 * Edge-safe on purpose: the proxy imports this module, so it stays free of
 * `next/headers`, the database and any Node built-in.
 */

import {
  cleanAttributionPath,
  cleanAttributionText,
  readCookie,
} from "@/lib/acquisition/attribution-values";

export const SITE_REF_COOKIE = "louez_site_ref";

/** 30 days, as the referral and sign-up origin cookies. */
export const SITE_REF_COOKIE_MAX_AGE = 60 * 60 * 24 * 30;

const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"] as const;

type UtmKey = (typeof UTM_KEYS)[number];

export type SiteRef = {
  ref_page?: string;
  ref_cta?: string;
} & Partial<Record<UtmKey, string>>;

/** The site's button names: `home_hero`, `sector_hero_demo`, `site_to_app_link`. */
const CTA = /^[a-z0-9][a-z0-9_-]{0,63}$/i;

/** The cookie's longest accepted value. */
const MAX_COOKIE_LENGTH = 2048;

/**
 * The checked values of a link's query or of the cookie: null unless the page or the
 * button is there, since the utm alone do not say the visitor came from the site.
 */
function readSiteRef(get: (key: string) => string | null | undefined): SiteRef | null {
  const ref: SiteRef = {};
  const page = cleanAttributionPath(get("ref_page"));
  if (page) ref.ref_page = page;
  const cta = get("ref_cta")?.trim();
  if (cta && CTA.test(cta)) ref.ref_cta = cta;
  if (!ref.ref_page && !ref.ref_cta) return null;
  for (const key of UTM_KEYS) {
    const value = cleanAttributionText(get(key));
    if (value) ref[key] = value;
  }
  return ref;
}

/** What a link from the site carries, or null for any other arrival. */
export function siteRefFromSearchParams(params: URLSearchParams): SiteRef | null {
  return readSiteRef((key) => params.get(key));
}

/** The cookie's value: the checked keys, as a query string. */
export function serializeSiteRef(ref: SiteRef): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(ref)) {
    if (value) params.set(key, value);
  }
  return params.toString();
}

/** The cookie as a Cookie header carries it (percent-encoded once), or null. */
export function parseSiteRefCookie(value: string | null | undefined): SiteRef | null {
  if (!value || value.length > MAX_COOKIE_LENGTH) return null;
  let query: string;
  try {
    query = decodeURIComponent(value);
  } catch {
    return null;
  }
  return siteRefFromSearchParams(new URLSearchParams(query));
}

/** The site page and button of a request's cookies (see `parseSiteRefCookie`). */
export function readSiteRefCookie(headers: Headers | null | undefined): SiteRef | null {
  return parseSiteRefCookie(readCookie(headers?.get("cookie"), SITE_REF_COOKIE));
}

/** The event's properties: `site_ref_page`, `site_ref_cta`, `site_ref_utm_*`. */
export function siteRefEventProperties(ref: SiteRef | null): Record<string, string> {
  const properties: Record<string, string> = {};
  if (ref?.ref_page) properties.site_ref_page = ref.ref_page;
  if (ref?.ref_cta) properties.site_ref_cta = ref.ref_cta;
  for (const key of UTM_KEYS) {
    const value = ref?.[key];
    if (value) properties[`site_ref_${key}`] = value;
  }
  return properties;
}

/**
 * The person's own: `first_site_ref_page` and `first_site_ref_cta`, set once, so a
 * later step (first product, first booking, subscription) can be broken down by them.
 */
export function siteRefPersonProperties(ref: SiteRef | null): Record<string, string> {
  const properties: Record<string, string> = {};
  if (ref?.ref_page) properties.first_site_ref_page = ref.ref_page;
  if (ref?.ref_cta) properties.first_site_ref_cta = ref.ref_cta;
  return properties;
}
