import type { Metadata } from "next";
import { Suspense } from "react";

import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages } from "next-intl/server";

import { LagonThemeRoot } from "@/components/dashboard/lagon-theme-root";

// The page reads its link on every request.
export const instant = false;

// Its URL holds the link's secret: no other site learns it, and no search engine.
export const metadata: Metadata = {
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

/**
 * A signing link's page: the customer's, full screen, with nothing of the
 * dashboard, in the language they chose (`?lang`, which the proxy hands to
 * i18n/request.ts). Its screens read the `signing` words only.
 */
const SigningLayout = async ({ children }: { children: React.ReactNode }) => {
  const [locale, messages] = await Promise.all([getLocale(), getMessages()]);
  return (
    <NextIntlClientProvider locale={locale} messages={{ signing: messages.signing }}>
      <LagonThemeRoot />
      <div className="dashboard theme-lagon bg-background min-h-dvh px-l py-xl sm:px-xl sm:py-xxl">
        <div className="mx-auto w-full max-w-3xl">
          <Suspense>{children}</Suspense>
        </div>
      </div>
    </NextIntlClientProvider>
  );
};

export default SigningLayout;
