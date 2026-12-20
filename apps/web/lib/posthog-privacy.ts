import type { BeforeSendFn, Properties } from "posthog-js";

/**
 * What analytics may keep of an address. Inside the Louez app (`strip`) an
 * address loses its query string and its fragment. In a browser
 * (`mask-dashboard-search`) it keeps them, but what was typed in a search box
 * of the dashboard is masked: a search for a renter puts their name, e-mail
 * or phone in the URL (the customers list, the reservations list).
 */
export type AnalyticsUrlRule = "strip" | "mask-dashboard-search";

/** The query parameters holding what a user typed in a search box. */
export const SEARCH_QUERY_PARAMS: readonly string[] = ["search", "q", "query"];

const MASKED = "<masked>";

/** Properties holding an address: `$current_url`, `$referrer`, `$pathname`, `$session_entry_url`… */
const URL_PROPERTY = /(?:url|href|referrer|pathname)$/i;
const ABSOLUTE_URL = /^https?:\/\//i;
/** Nested properties (`$set`, `$initial_person_info`) are read this deep. */
const MAX_DEPTH = 4;
const RELATIVE_BASE = "http://relative.invalid";

const maskDashboardSearch = (value: string): string => {
  const absolute = ABSOLUTE_URL.test(value);
  let url: URL;
  try {
    url = new URL(value, RELATIVE_BASE);
  } catch {
    return value;
  }
  if (url.pathname !== "/dashboard" && !url.pathname.startsWith("/dashboard/")) return value;
  let masked = false;
  for (const name of SEARCH_QUERY_PARAMS) {
    if (url.searchParams.has(name)) {
      url.searchParams.set(name, MASKED);
      masked = true;
    }
  }
  if (!masked) return value;
  return absolute ? url.toString() : `${url.pathname}${url.search}${url.hash}`;
};

/** An address as analytics may keep it under `rule`. */
export function sanitizeAnalyticsUrl(value: string, rule: AnalyticsUrlRule): string {
  return rule === "strip" ? value.replace(/[?#][\s\S]*$/, "") : maskDashboardSearch(value);
}

const isPlainObject = (value: unknown): value is Properties => {
  if (value === null || typeof value !== "object") return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
};

const sanitizeValue = (
  key: string,
  value: unknown,
  rule: AnalyticsUrlRule,
  depth: number,
): unknown => {
  if (typeof value === "string") {
    return URL_PROPERTY.test(key) || ABSOLUTE_URL.test(value)
      ? sanitizeAnalyticsUrl(value, rule)
      : value;
  }
  if (depth >= MAX_DEPTH) return value;
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(key, item, rule, depth + 1));
  }
  return isPlainObject(value) ? sanitizeProperties(value, rule, depth + 1) : value;
};

/** Every address among `properties`, at any depth, as analytics may keep it. */
export function sanitizeProperties(
  properties: Properties,
  rule: AnalyticsUrlRule,
  depth = 0,
): Properties {
  return Object.fromEntries(
    Object.entries(properties).map(([key, value]) => [key, sanitizeValue(key, value, rule, depth)]),
  );
}

/** PostHog's last step before an event leaves: its addresses, person properties included. */
export const analyticsUrlPrivacy =
  (rule: AnalyticsUrlRule): BeforeSendFn =>
  (event) => {
    if (!event) return event;
    return {
      ...event,
      properties: sanitizeProperties(event.properties, rule),
      ...(event.$set ? { $set: sanitizeProperties(event.$set, rule) } : {}),
      ...(event.$set_once ? { $set_once: sanitizeProperties(event.$set_once, rule) } : {}),
    };
  };
