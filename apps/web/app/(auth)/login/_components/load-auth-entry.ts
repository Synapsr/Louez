import { cookies } from "next/headers";

import { LAST_LOGIN_METHOD_COOKIE, PASSKEY_ORIGIN } from "@louez/auth";

import { resolveSignupOrigin } from "@/lib/acquisition/signup-origin";
import { getInstanceConfig } from "@/lib/deployment";
import { getReferralInviteContext } from "@/lib/referral/invite";

import { pickLoginSky } from "./login-panel";
import { resolveSignInMethods } from "./sign-in-methods";
import { lastMethodOffered, parseLastLoginMethod } from "./util.last-sign-in-method";

/**
 * What both doors (/login, /signup) need before their first render: the referral, the visitor's
 * origin, the instance's methods, this browser's last method (so the right step and badge are in
 * the server HTML), the origin passkeys work on and the visit's sky.
 */
export async function loadAuthEntry(searchParams: Promise<{ from?: string | string[] }>) {
  const [referral, signupOrigin, cookieStore] = await Promise.all([
    getReferralInviteContext(),
    searchParams.then(({ from }) => resolveSignupOrigin(from)),
    cookies(),
  ]);
  const signInMethods = resolveSignInMethods(getInstanceConfig());
  const lastMethod = lastMethodOffered(
    signInMethods,
    parseLastLoginMethod(cookieStore.get(LAST_LOGIN_METHOD_COOKIE)?.value),
  );

  return {
    referral,
    signupOrigin,
    signInMethods,
    lastMethod,
    passkeyOrigin: PASSKEY_ORIGIN,
    sky: pickLoginSky(),
  };
}
