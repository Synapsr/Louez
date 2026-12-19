import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";

import { LagonThemeRoot } from "@/components/dashboard/lagon-theme-root";

export const InvitationLayoutContent = async ({ children }: { children: React.ReactNode }) => {
  const messages = await getMessages();

  // An invitation opens the back office: it wears Lagon, like the sign-in (audit AA 2026-11-30).
  return (
    <NextIntlClientProvider messages={messages}>
      <LagonThemeRoot />
      <div className="dashboard theme-lagon">{children}</div>
    </NextIntlClientProvider>
  );
};
