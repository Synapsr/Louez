import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";

import { Logo } from "@louez/ui";

import { LagonThemeRoot } from "@/components/dashboard/lagon-theme-root";

export const OAuthLayoutContent = async ({ children }: { children: React.ReactNode }) => {
  const messages = await getMessages();

  return (
    <NextIntlClientProvider messages={messages}>
      <LagonThemeRoot />
      <div className="dashboard theme-lagon bg-background min-h-screen px-xl py-[calc(var(--space-xxl)*4/3)] sm:py-[calc(var(--space-xxl)*2)]">
        <div className="mx-auto w-full max-w-lg space-y-xxl">
          <Logo className="text-foreground" />
          {children}
        </div>
      </div>
    </NextIntlClientProvider>
  );
};
