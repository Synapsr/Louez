import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";

import { LagonThemeRoot } from "@/components/dashboard/lagon-theme-root";
import { PostHogProvider } from "@/components/posthog-provider";
import { ThemeProvider } from "@/components/theme-provider";

import { auth } from "@/lib/auth";
import { isCurrentUserPlatformAdmin } from "@/lib/platform-admin";
import { createLoginUrl, LOGIN_CALLBACK_PATH_HEADER } from "@/lib/utils/util.url";

import { AdminHeader } from "./_components/header";

/**
 * Platform-admin area, served OUTSIDE the per-store dashboard. This layout is the
 * security boundary for everything under /admin: it runs server-side on every request
 * and redirects anyone who is not an authenticated platform admin. Pages below re-check
 * as defense-in-depth, but this guard is what makes the area safe.
 */
export const AdminLayoutContent = async ({ children }: { children: React.ReactNode }) => {
  const session = await auth();

  if (!session?.user?.id) {
    const callbackUrl = (await headers()).get(LOGIN_CALLBACK_PATH_HEADER);
    redirect(createLoginUrl(callbackUrl));
  }

  // Hard gate: only platform admins may reach any /admin route.
  const isAdmin = await isCurrentUserPlatformAdmin();
  if (!isAdmin) {
    redirect("/dashboard");
  }

  const messages = await getMessages();

  return (
    <NextIntlClientProvider messages={messages}>
      <PostHogProvider
        user={{
          id: session.user.id,
          email: session.user.email || "",
          name: session.user.name,
        }}
      >
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <LagonThemeRoot />
          <div className="theme-lagon bg-muted min-h-screen">
            <AdminHeader userEmail={session.user.email || ""} userImage={session.user.image} />
            <main className="mx-auto max-w-7xl px-xl py-[calc(var(--space-xxl)*4/3)] sm:px-xxl lg:px-[calc(var(--space-xxl)*4/3)]">
              {children}
            </main>
          </div>
        </ThemeProvider>
      </PostHogProvider>
    </NextIntlClientProvider>
  );
};
