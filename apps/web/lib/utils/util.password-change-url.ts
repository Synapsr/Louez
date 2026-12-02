import { z } from "zod";

/** Where a session goes while its user must replace a temporary password. */
const CHANGE_PASSWORD_PATH = "/change-password";

/** The query parameter that carries where to go once the password is changed. */
const RETURN_PARAM = "callbackUrl";

/** A placeholder origin: a path resolved against it must stay on it. */
const SAME_ORIGIN = "https://louez.invalid";

/**
 * `value` as a path of this app, or null. Never another site, whatever its
 * spelling: an absolute URL, `//host`, `/\host`, a tab inside the slashes, a
 * `javascript:` URL. The path of an OAuth authorization request, with its
 * encoded redirect URI, is kept as it is.
 */
export function internalPath(value: string | null | undefined): string | null {
  if (!value?.startsWith("/")) return null;
  let url: URL;
  try {
    url = new URL(value, SAME_ORIGIN);
  } catch {
    return null;
  }
  return url.origin === SAME_ORIGIN ? `${url.pathname}${url.search}${url.hash}` : null;
}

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
