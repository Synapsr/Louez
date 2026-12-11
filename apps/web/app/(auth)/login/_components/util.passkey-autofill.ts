export type AutofillErrorKey = "errors.notFound" | "errors.cancelled" | "errors.failed";

export type AutofillOutcome =
  | { kind: "success" }
  /** Nothing to say and nothing to retry. */
  | { kind: "silent" }
  /** Nothing to say, but offer the passkey again. */
  | { kind: "retrySilent" }
  | { kind: "visible"; errorKey: AutofillErrorKey };

/**
 * What a passkey offered in the e-mail field (conditional mediation) ended with, from Better
 * Auth's result. Only a real failure is shown: the person picked a passkey and it did not work.
 */
export const classifyPasskeyAutofillResult = ({
  succeeded,
  code,
}: {
  succeeded: boolean;
  code: string | null;
}): AutofillOutcome => {
  if (succeeded) return { kind: "success" };
  // A failed options request (network), with no code.
  if (code === null) return { kind: "silent" };
  // The sheet was dismissed or timed out (NotAllowedError): offer it again.
  if (code === "ERROR_PASSTHROUGH_SEE_CAUSE_PROPERTY") return { kind: "retrySilent" };
  // Another ceremony took over (the explicit link, a refresh, leaving the step), the browser
  // cannot autofill, or the configuration does not match this host: never a message.
  if (code === "AUTH_CANCELLED" || code.startsWith("ERROR_")) return { kind: "silent" };
  // The rate limit (20 a minute): never loop on it.
  if (code === "TOO_MANY_REQUESTS") return { kind: "silent" };
  if (code === "PASSKEY_NOT_FOUND") return { kind: "visible", errorKey: "errors.notFound" };
  // The challenge expired, or another tab overwrote it: trying again works.
  if (code === "CHALLENGE_NOT_FOUND") return { kind: "visible", errorKey: "errors.cancelled" };
  // AUTHENTICATION_FAILED (a bad signature or counter, no user verification) included.
  return { kind: "visible", errorKey: "errors.failed" };
};
