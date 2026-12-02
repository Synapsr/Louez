import { z } from "zod";

import { internalPath } from "@/lib/utils/util.url";

/** Where a session goes while its user must replace a temporary password. */
const CHANGE_PASSWORD_PATH = "/change-password";

/** The query parameter that carries where to go once the password is changed. */
const RETURN_PARAM = "callbackUrl";

/** The password change, carrying where to go afterwards when that is a path of this app. */
export function changePasswordUrl(returnTo: string | null | undefined): string {
  const path = internalPath(returnTo);
  if (!path) return CHANGE_PASSWORD_PATH;
  return `${CHANGE_PASSWORD_PATH}?${new URLSearchParams({ [RETURN_PARAM]: path }).toString()}`;
}

const signedInSchema = z.object({
  user: z.object({ mustChangePassword: z.boolean().optional() }),
});

/**
 * Where a password sign-in goes next: `callbackUrl`, unless the account must
 * first replace a temporary password (what `/sign-in/email` answered). Then
 * the password change, which goes on to `callbackUrl` once it is done.
 */
export function afterPasswordSignIn(signedIn: unknown, callbackUrl: string): string {
  const parsed = signedInSchema.safeParse(signedIn);
  return parsed.success && parsed.data.user.mustChangePassword === true
    ? changePasswordUrl(callbackUrl)
    : callbackUrl;
}
