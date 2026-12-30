"use client";

import { useEffect, useRef } from "react";

import { UserPlus } from "lucide-react";
import { useTranslations } from "next-intl";
import { usePostHog } from "posthog-js/react";

import { Alert, AlertDescription } from "@louez/ui";
import { cn } from "@louez/utils";

import { useInstanceConfig } from "@/components/instance-provider";
import { Ciel } from "@/components/shared/ciel";
import { LouezLockup } from "@/components/shared/louez-lockup";
import { INK_SKY_VEIL } from "@/components/shared/sky-veil";
import {
  referralAnalyticsBaseProperties,
  referralAnalyticsEvents,
} from "@/lib/referral/analytics-events";
import type { ReferralInviteContext } from "@/lib/referral/invite";
import { REEENT_SIGNUP_ORIGIN, type SignupOrigin } from "@/lib/utils/signup-origin";

import { AuthLagonScope } from "../../auth-lagon-scope";
import { LoginForm } from "./login-form";
import { LoginLegalNotice } from "./login-legal-notice";
import { LOGIN_SKY_LOOP_SECONDS, LOGIN_SKY_MATTER, type LoginSky } from "./login-panel";
import { LoginReeentJoinPanel, type ReeentLaunchCohort } from "./login-reeent-join-panel";
import { LoginSocialProof } from "./login-social-proof";
import type { SignInMethods } from "./sign-in-methods";
import type { AuthMode } from "./util.auth-door";
import type { LastSignInMethod } from "./util.last-sign-in-method";

interface LoginPageClientProps {
  mode: AuthMode;
  referral: ReferralInviteContext | null;
  /** Where the visitor came from, so the entry step can greet them for it. */
  signupOrigin: SignupOrigin | null;
  signInMethods: SignInMethods;
  lastMethod: LastSignInMethod | null;
  passkeyOrigin: string | null;
  /** The visit's sky, drawn on the server. */
  sky: LoginSky;
  /** reeent's launch cohort, read for visitors sent by reeent on an instance that bills. */
  reeentCohort: ReeentLaunchCohort | null;
}

export const LoginPageClient = ({
  mode,
  referral,
  signupOrigin,
  signInMethods,
  lastMethod,
  passkeyOrigin,
  sky,
  reeentCohort,
}: LoginPageClientProps) => {
  const t = useTranslations("auth");
  const posthog = usePostHog();
  const { billingEnabled } = useInstanceConfig();
  const hasTrackedReferralInvite = useRef(false);

  useEffect(() => {
    if (!referral || hasTrackedReferralInvite.current) return;

    hasTrackedReferralInvite.current = true;
    posthog.capture(referralAnalyticsEvents.inviteLanded, {
      ...referralAnalyticsBaseProperties,
      placement: mode === "signup" ? "auth_signup" : "auth_login",
      auth_mode: mode,
      has_referrer_name: Boolean(referral.referrerName),
      referred_reward_free_reservations: referral.freeReservations,
    });
  }, [mode, posthog, referral]);

  const referralBanner = referral ? (
    <Alert variant="warning" role="status">
      <UserPlus aria-hidden />
      <AlertDescription>
        {referral.referrerName
          ? t("referralBanner", { storeName: referral.referrerName })
          : t("referralBannerGeneric")}
      </AlertDescription>
    </Alert>
  ) : null;

  const loginForm = (
    <LoginForm
      mode={mode}
      methods={signInMethods}
      lastMethod={lastMethod}
      passkeyOrigin={passkeyOrigin}
      signupOrigin={signupOrigin}
    />
  );

  // Loueurs sent by reeent get reeent's look and, in place of Louez's reviews and
  // figures, how joining reeent works; on phones the panel follows the form.
  if (signupOrigin === REEENT_SIGNUP_ORIGIN) {
    return (
      <div className="bg-background grid min-h-screen lg:grid-cols-2">
        <main className="relative flex flex-col items-center px-4 pt-11 pb-7 lg:justify-center lg:px-16 lg:pt-12 lg:pb-24">
          <div className="w-full max-w-[420px] space-y-4">
            {referralBanner}
            {loginForm}
          </div>

          <LoginLegalNotice variant="reeent" />
        </main>

        <LoginReeentJoinPanel cohort={reeentCohort} />
      </div>
    );
  }

  return (
    <AuthLagonScope>
      <div className="flex min-h-screen p-m">
        {/* --legal-line-clearance under lg: room for the legal line (absolute, up to 3 lines on a
          phone) so it never covers the form when its links row and errors make it taller
          (iPhone SE, zoom 200 %). The step sits in the middle of the column (my-auto); the lockup
          at the top has a twin spacer at the bottom, so the step stays centred on the column and
          never runs under the lockup. */}
        <div className="bg-background relative flex flex-1 flex-col items-center [--legal-line-clearance:calc(var(--space-xxl)*4)] p-xxl pb-(--legal-line-clearance) lg:p-[calc(var(--space-xxl)*2)] lg:pb-xl">
          {/* The brand lockup, symbol and word in ink, at the column's top left. */}
          <LouezLockup className="w-full" />

          <div className="my-auto w-full max-w-md space-y-xl py-xxl">
            {referralBanner}

            {loginForm}
          </div>

          <div aria-hidden className="h-7 shrink-0" />

          <LoginLegalNotice />
        </div>

        {/* A sky, live: the door of the back office, with Louez Cloud's social proof on both
          doors, which a self-hosted instance cannot claim. Hidden below lg, it takes no live slot
          and loads no runtime there. */}
        <Ciel
          animated
          name={sky}
          loop={LOGIN_SKY_LOOP_SECONDS}
          className={cn(
            "text-foreground hidden flex-col items-center justify-center corner-xl p-[calc(var(--space-xxl)*2)] lg:flex lg:w-1/2",
            LOGIN_SKY_MATTER,
          )}
        >
          {billingEnabled ? (
            <>
              <div aria-hidden className={INK_SKY_VEIL} />
              <LoginSocialProof />
            </>
          ) : null}
        </Ciel>
      </div>
    </AuthLagonScope>
  );
};
