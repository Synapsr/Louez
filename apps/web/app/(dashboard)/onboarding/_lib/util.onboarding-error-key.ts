import { ORPCError } from "@orpc/client";

import { isStaleBuildError } from "@/lib/app-version/stale-build";
import { apiErrorCode, apiErrorKey } from "@/lib/orpc/errors";

/** An `errors.*` translation key, nothing else: no spaces, no free text. */
const TRANSLATION_KEY = /^errors\.[a-zA-Z0-9_.-]+$/;
/** A stable error code: `STORE_SLUG_TAKEN`, `BAD_REQUEST`. */
const ERROR_CODE = /^[A-Z][A-Z0-9_]*$/;
/** What browsers say when a request never reached the server. */
const FETCH_FAILURE = /failed to fetch|networkerror|load failed|network request failed/i;

const isOffline = () => typeof navigator !== "undefined" && navigator.onLine === false;

function networkErrorKey(error: Error): string | null {
  if (error.name === "TimeoutError" || error.name === "AbortError") return "timeout";
  if (error instanceof TypeError && FETCH_FAILURE.test(error.message)) return "network_error";
  return isOffline() ? "network_error" : null;
}

/**
 * The cause of an onboarding error, for analytics. Only names: a translation
 * key, a code, a kind of failure; never a message, which could carry what the
 * user typed. `unknown` when nothing names it.
 */
export function resolveOnboardingErrorKey(error: unknown): string {
  const apiKey = apiErrorKey(error);
  if (apiKey && TRANSLATION_KEY.test(`errors.${apiKey}`)) return `errors.${apiKey}`;
  if (isStaleBuildError(error)) return "stale_build";

  if (error instanceof ORPCError) {
    const code = apiErrorCode(error);
    if (code && ERROR_CODE.test(code)) return code;
    return ERROR_CODE.test(error.code) ? `orpc.${error.code}` : "unknown";
  }
  if (!(error instanceof Error)) return "unknown";

  const network = networkErrorKey(error);
  if (network) return network;
  if (TRANSLATION_KEY.test(error.message)) return error.message;
  return error.name === "ZodError" ? "zod_validation" : "unknown";
}
