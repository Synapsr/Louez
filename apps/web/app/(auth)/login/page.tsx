import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { redirectIfPasswordChangeRequired } from "@/lib/password-change";

import { loadAuthEntry } from "./_components/load-auth-entry";
import { LoginPageClient } from "./_components/login-page-client";
import { signInCallbackUrl } from "./_components/util.callback-url";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth");

  return {
    title: t("login"),
    description: t("loginDescription"),
  };
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) {
    for (const item of [value ?? []].flat()) query.append(name, item);
  }
  // Signed in with a temporary password: the change comes before anything
  // else, then the authorization or the page the sign-in was for.
  await redirectIfPasswordChangeRequired(signInCallbackUrl(query));
  const entry = await loadAuthEntry(searchParams);

  return (
    <Suspense>
      <LoginPageClient mode="login" {...entry} />
    </Suspense>
  );
}
