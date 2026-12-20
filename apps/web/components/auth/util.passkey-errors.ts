import { getMutationAuthCode } from "@/lib/utils/util.auth-error";

/** Never render raw browser/server errors: they may contain technical details. */
export const passkeyErrorKey = (
  error: unknown,
):
  | "errors.cancelled"
  | "errors.notFound"
  | "errors.alreadyRegistered"
  | "errors.reauthenticate"
  | "errors.rateLimited"
  | "errors.failed" => {
  const code = getMutationAuthCode(error);
  if (code === "SESSION_NOT_FRESH" || code === "UNAUTHORIZED" || code === "SESSION_REQUIRED") {
    return "errors.reauthenticate";
  }
  if (code === "TOO_MANY_REQUESTS") return "errors.rateLimited";
  // The credential was deleted on the server but still sits in the browser's keychain.
  if (code === "PASSKEY_NOT_FOUND") return "errors.notFound";
  if (code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED" || code === "PREVIOUSLY_REGISTERED") {
    return "errors.alreadyRegistered";
  }
  if (
    code === "AUTH_CANCELLED" ||
    code === "ERROR_CEREMONY_ABORTED" ||
    code === "ERROR_PASSTHROUGH_SEE_CAUSE_PROPERTY" ||
    code === "REGISTRATION_CANCELLED" ||
    // An expired or overwritten challenge (another tab started a ceremony meanwhile).
    code === "CHALLENGE_NOT_FOUND"
  )
    return "errors.cancelled";
  // AUTHENTICATION_FAILED included: the server rejected the signature, counter or user
  // verification, which no retry of the same key fixes.
  return "errors.failed";
};

/** The person closed the browser's sheet, or another ceremony took over: nothing to say. */
export const isPasskeyCancellation = (code: string | null): boolean =>
  code === "ERROR_CEREMONY_ABORTED" ||
  code === "ERROR_PASSTHROUGH_SEE_CAUSE_PROPERTY" ||
  code === "AUTH_CANCELLED";
