import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { getTranslations } from "next-intl/server";

import { cn } from "@louez/utils";

import { Ciel } from "@/components/shared/ciel";
import { LouezLockup } from "@/components/shared/louez-lockup";
import { auth, passwordChangeSession } from "@/lib/auth";
import { internalPath } from "@/lib/utils/util.url";

import { AuthLagonScope } from "../auth-lagon-scope";
import {
  LOGIN_SKY_LOOP_SECONDS,
  LOGIN_SKY_MATTER,
  pickLoginSky,
} from "../login/_components/login-panel";
import { RequiredPasswordChangeForm } from "./_components/required-password-change-form";

// Reads the session: request-bound, like the sign-in page.
export const instant = false;

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations("auth.passwordChange");
  return { title: t("title") };
};

/**
 * The one page a session reaches while its user must replace a temporary
 * password (`users.must_change_password`). Outside the dashboard's layout, so
 * nothing there can send it back here in a loop. Without a session: the
 * sign-in; with no change to make: the dashboard. Once the password is
 * changed, `callbackUrl` when it is a path of this app (an OAuth
 * authorization the sign-in was for), else the dashboard.
 */
const ChangePasswordPage = async ({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string | string[] }>;
}) => {
  const session = await passwordChangeSession();
  if (!session) {
    redirect((await auth()) ? "/dashboard" : "/login");
  }

  const { callbackUrl } = await searchParams;
  const returnTo = internalPath([callbackUrl].flat()[0]);

  // The sign-in's frame: the lockup over a centred column, a sky beside it.
  return (
    <AuthLagonScope>
      <main className="flex min-h-screen p-m">
        <div className="bg-background flex flex-1 flex-col items-center p-xxl lg:p-[calc(var(--space-xxl)*2)]">
          <LouezLockup className="w-full" />
          <div className="my-auto w-full max-w-md py-xxl">
            <RequiredPasswordChangeForm email={session.user.email} returnTo={returnTo} />
          </div>
          {/* The lockup's twin, so the form stays centred on the column. */}
          <div aria-hidden className="h-7 shrink-0" />
        </div>
        <Ciel
          animated
          name={pickLoginSky()}
          loop={LOGIN_SKY_LOOP_SECONDS}
          className={cn("hidden corner-xl lg:flex lg:w-1/2", LOGIN_SKY_MATTER)}
        />
      </main>
    </AuthLagonScope>
  );
};

export default ChangePasswordPage;
