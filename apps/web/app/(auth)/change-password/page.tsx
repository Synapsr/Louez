import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { getTranslations } from "next-intl/server";

import { auth, passwordChangeSession } from "@/lib/auth";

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
 * sign-in; with no change to make: the dashboard.
 */
const ChangePasswordPage = async () => {
  const session = await passwordChangeSession();
  if (!session) {
    redirect((await auth()) ? "/dashboard" : "/login");
  }

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-md">
        <RequiredPasswordChangeForm email={session.user.email} />
      </div>
    </main>
  );
};

export default ChangePasswordPage;
