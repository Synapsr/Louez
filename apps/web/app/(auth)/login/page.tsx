import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { loadAuthEntry } from "./_components/load-auth-entry";
import { LoginPageClient } from "./_components/login-page-client";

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
  searchParams: Promise<{ from?: string | string[] }>;
}) {
  const entry = await loadAuthEntry(searchParams);

  return (
    <Suspense>
      <LoginPageClient mode="login" {...entry} />
    </Suspense>
  );
}
