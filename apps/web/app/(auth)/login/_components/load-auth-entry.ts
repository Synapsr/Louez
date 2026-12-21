import { cookies } from "next/headers";

import { LAST_LOGIN_METHOD_COOKIE, PASSKEY_ORIGIN } from "@louez/auth";
import { getMarketplaceCohortStatus } from "@louez/api/services";

import { env } from "@/env";
import { resolveSignupOrigin } from "@/lib/acquisition/signup-origin";
import { isBillingEnabled } from "@/lib/billing/mode";
import { getInstanceConfig } from "@/lib/deployment";
import { getNativeAppContext } from "@/lib/native/app-context.server";
import { getReferralInviteContext } from "@/lib/referral/invite";
import { REEENT_SIGNUP_ORIGIN } from "@/lib/utils/signup-origin";

import type { ReeentLaunchCohort } from "./login-reeent-join-panel";
import { pickLoginSky } from "./login-panel";
import { resolveSignInMethods } from "./sign-in-methods";
import { lastMethodOffered, parseLastLoginMethod } from "./util.last-sign-in-method";

/**
 * The launch offer shown to loueurs sent by reeent: a billing promise, so only on an instance
 * that bills, and a live count, since stale « places restantes » would mislead. A count that
 * fails hides the offer and keeps the sign-in.
 */
async function loadReeentCohort(): Promise<ReeentLaunchCohort | null> {
  if (!isBillingEnabled()) return null;
  const cohort = await getMarketplaceCohortStatus(env.REEENT_LAUNCH_COHORT_SIZE).catch(() => null);
  return cohort ? { remaining: cohort.remaining, total: cohort.total } : null;
}

/**
 * What both doors (/login, /signup) need before their first render: the referral, the visitor's
 * origin, the instance's methods, this browser's last method (so the right step and badge are in
 * the server HTML), the origin passkeys work on, the visit's sky and, for visitors sent by
 * reeent, reeent's launch cohort.
 */
export async function loadAuthEntry(searchParams: Promise<{ from?: string | string[] }>) {
  const [referral, signupOrigin, cookieStore] = await Promise.all([
    getReferralInviteContext(),
    searchParams.then(({ from }) => resolveSignupOrigin(from)),
    cookies(),
  ]);
  const instanceMethods = resolveSignInMethods(getInstanceConfig());
  // Google refuses to sign in inside an app's web view: the Louez app offers
  // the e-mail code and the password (passkeys are off there, see
  // usePasskeyCapabilities).
  const { isNativeApp } = await getNativeAppContext();
  const signInMethods = isNativeApp ? { ...instanceMethods, google: false } : instanceMethods;
  const lastMethod = lastMethodOffered(
    signInMethods,
    parseLastLoginMethod(cookieStore.get(LAST_LOGIN_METHOD_COOKIE)?.value),
  );
  const reeentCohort = signupOrigin === REEENT_SIGNUP_ORIGIN ? await loadReeentCohort() : null;

  return {
    referral,
    signupOrigin,
    signInMethods,
    lastMethod,
    passkeyOrigin: PASSKEY_ORIGIN,
    sky: pickLoginSky(),
    reeentCohort,
  };
}
