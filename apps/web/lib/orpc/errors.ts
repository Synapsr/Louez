import { ORPCError } from "@orpc/client";

/**
 * The `errors.*` translation key to show for an API error, without its
 * `errors.` prefix, or null when it has none (show `errors.generic`).
 *
 * Agent-ready procedures put it in `data.i18nKey` and keep `message` in plain
 * English for agents (packages/api platform/errors.ts); older procedures put
 * the key in `message`.
 */
export function apiErrorKey(error: unknown): string | null {
  if (!(error instanceof ORPCError)) return null;
  const data = error.data as { i18nKey?: unknown } | undefined;
  const key = typeof data?.i18nKey === "string" ? data.i18nKey : error.message;
  return key.startsWith("errors.") ? key.slice("errors.".length) : null;
}

/**
 * The full `errors.*` key to show for an API error: its own when the
 * messages hold it (`has`), else `errors.generic`.
 */
export function apiErrorMessageKey(error: unknown, has: (key: string) => boolean): string {
  const key = apiErrorKey(error);
  return key && has(`errors.${key}`) ? `errors.${key}` : "errors.generic";
}

/** A translator of the `errors` namespace, `useTranslations("errors")`. */
interface ErrorsTranslator {
  (key: string): string;
  has: (key: string) => boolean;
}

/**
 * The text to show for an API error, from the `errors` namespace: the error's
 * own message, else `fallback`'s (what the screen was doing), else the generic one.
 */
export function apiErrorText(error: unknown, t: ErrorsTranslator, fallback = "generic"): string {
  const key = apiErrorKey(error);
  if (key && t.has(key)) return t(key);
  return t(t.has(fallback) ? fallback : "generic");
}

/** The stable code of an API error (`CUSTOMER_EMAIL_TAKEN`), or null. */
export function apiErrorCode(error: unknown): string | null {
  if (!(error instanceof ORPCError)) return null;
  const data = error.data as { code?: unknown } | undefined;
  return typeof data?.code === "string" ? data.code : null;
}

/** The facts an API error carries (`data.details`), to parse with the contract's schema. */
export function apiErrorDetails(error: unknown): unknown {
  if (!(error instanceof ORPCError)) return undefined;
  return (error.data as { details?: unknown } | undefined)?.details;
}

/** A return refused because its late fee began after the dialog showed none: it is shown before anything else. */
export const isLateFeeUnseen = (error: unknown): boolean =>
  apiErrorCode(error) === "LATE_FEE_REASON_REQUIRED";
