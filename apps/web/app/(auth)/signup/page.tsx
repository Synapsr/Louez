import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { loadAuthEntry } from "../login/_components/load-auth-entry";
import { LoginPageClient } from "../login/_components/login-page-client";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth");

  return {
    title: t("signupTitle"),
    description: t("signupDescription"),
  };
}

/**
 * The sign-up door: the same flow as /login (an e-mail code creates the account on the
 * platform), opened on creating a store. On a standalone instance it opens the password
 * sign-up; REGISTRATION_CLOSED stays the server's guard there.
 */
export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string | string[] }>;
}) {
  const entry = await loadAuthEntry(searchParams);

  return (
    <Suspense>
      <LoginPageClient mode="signup" {...entry} />
    </Suspense>
  );
}
