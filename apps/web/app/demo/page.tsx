import { NextIntlClientProvider } from "next-intl";
import { getLocale } from "next-intl/server";
import { notFound } from "next/navigation";

import { BrowserDemo } from "@/components/demo/browser-demo";
import { DemoPicker } from "@/components/demo/demo-picker";
import { isLocale, defaultLocale } from "@/i18n/config";
import { browserCatalog } from "@/lib/demo/browser-catalog";
import { isDemoVerticalKey } from "@/lib/demo/verticals";
import { isStandaloneMode } from "@/lib/deployment";
import { createDemoPeriod } from "@/lib/landing-demos/fixtures";
import { getDemoMessages, type DemoMessages } from "@/lib/landing-demos/messages";

export const instant = false;
export const metadata = { robots: { index: false, follow: false } };

export default async function DemoPage({
  searchParams,
}: {
  searchParams: Promise<{ trade?: string; locale?: string }>;
}) {
  if (isStandaloneMode()) notFound();
  const { trade, locale: requested } = await searchParams;
  const preferred = requested ?? (await getLocale());
  const locale = isLocale(preferred) ? preferred : defaultLocale;
  const messages = (await import(`@/messages/${locale}.json`)).default as DemoMessages;
  const selected = isDemoVerticalKey(trade);
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={{
        demo: messages.demo,
        ...(selected ? getDemoMessages("rental", messages) : {}),
      }}
    >
      {selected ? (
        <BrowserDemo
          key={trade}
          trade={trade}
          catalog={browserCatalog(trade, locale)}
          period={createDemoPeriod()}
        />
      ) : (
        <DemoPicker />
      )}
    </NextIntlClientProvider>
  );
}
