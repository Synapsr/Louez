import { COMMON_ORPC_ERROR_DEFS, ORPCError } from "@orpc/client";

import { LOUEZ_ERROR_CODES, LOUEZ_ERROR_I18N_KEYS } from "@louez/api/platform/error-registry";

import { staleBuildSignal } from "@/lib/app-version/stale-build";
import { apiErrorCode, apiErrorKey } from "@/lib/orpc/errors";

const ORPC_CODES: ReadonlySet<string> = new Set(Object.keys(COMMON_ORPC_ERROR_DEFS));
/** What browsers say when a request never reached the server. */
const FETCH_FAILURE = /failed to fetch|networkerror|load failed|network request failed/i;

const isOffline = () => typeof navigator !== "undefined" && navigator.onLine === false;

function networkErrorKey(error: Error): string | null {
  if (error.name === "TimeoutError" || error.name === "AbortError") return "timeout";
  if (error instanceof TypeError && FETCH_FAILURE.test(error.message)) return "network_error";
  return isOffline() ? "network_error" : null;
}

function apiErrorCause(error: ORPCError<string, unknown>): string | null {
  const code = apiErrorCode(error);
  if (code && LOUEZ_ERROR_CODES.has(code)) return code;
  if (staleBuildSignal(error) === "refused") return "stale_build";
  return ORPC_CODES.has(error.code) ? `orpc.${error.code}` : null;
}

/**
 * The cause of an onboarding error, for analytics, from closed lists only:
 * Louez's translation keys (the error registry's, or one `isKnownKey` finds
 * in the `errors` messages, given without its prefix), Louez's and oRPC's
 * codes, a kind of failure. Never a message, nor a key or a code the error
 * makes up, which could carry what the user typed. `unknown` when nothing
 * names it.
 */
export function resolveOnboardingErrorKey(
  error: unknown,
  isKnownKey: (key: string) => boolean,
): string {
  const knownKey = (key: string | null) =>
    key !== null && (LOUEZ_ERROR_I18N_KEYS.has(`errors.${key}`) || isKnownKey(key));

  const apiKey = apiErrorKey(error);
  if (knownKey(apiKey)) return `errors.${apiKey}`;
  if (error instanceof ORPCError) return apiErrorCause(error) ?? "unknown";
  if (!(error instanceof Error)) return "unknown";

  if (staleBuildSignal(error)) return "stale_build";
  const network = networkErrorKey(error);
  if (network) return network;
  const messageKey = error.message.startsWith("errors.")
    ? error.message.slice("errors.".length)
    : null;
  if (knownKey(messageKey)) return error.message;
  return error.name === "ZodError" ? "zod_validation" : "unknown";
}
