import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";

import { LagonThemeRoot } from "@/components/dashboard/lagon-theme-root";

export const LegalLayoutContent = async ({ children }: { children: React.ReactNode }) => {
  const messages = await getMessages();

  return (
    <NextIntlClientProvider messages={messages}>
      {/* Legal pages, account deletion: the back office's palette and type, like the sign-in (audit AA 2026-11-30). */}
      <LagonThemeRoot />
      <div className="dashboard theme-lagon min-h-screen bg-background">{children}</div>
    </NextIntlClientProvider>
  );
};
