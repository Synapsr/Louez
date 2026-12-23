import "@/lib/testing/install-dom";
// Before the modal, which builds the oRPC client with the `fetch` it finds.
import "@/lib/testing/fake-fetch";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, mock, test } from "node:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import { formatCurrency } from "@louez/utils";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { locales } from "@/i18n/config";
import { resolveFormatLocale } from "@/lib/i18n/format-locale";
import { mount, settle } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import type messages from "@/messages/en.json";

// The SMS top-up prices, sold in euros, read in the page's format locale in
// every language: "€0.07" in English, "0,07 €" in French, never the
// hand-built "0,07€" nor a symbol twice.

mock.module("next/link", {
  defaultExport: ({ href, children }: { href: string; children?: unknown }) => (
    <a href={href}>{children as never}</a>
  ),
});

const loadModal = () => import("./topup-modal");

const catalog = (locale: string): typeof messages =>
  JSON.parse(readFileSync(new URL(`../../../../messages/${locale}.json`, import.meta.url), "utf8"));

let unmount = () => {};
afterEach(() => {
  unmount();
  document.body.innerHTML = "";
});

const renderModal = async (locale: string) => {
  const { TopupModal } = await loadModal();
  const view = mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.example.com",
        NEXT_PUBLIC_APP_DOMAIN: "example.com",
      })}
    >
      <QueryClientProvider client={new QueryClient()}>
        <NextIntlClientProvider locale={locale} timeZone="Europe/Paris" messages={catalog(locale)}>
          <TopupModal open onOpenChange={() => {}} priceCents={12} planSlug="pro" />
        </NextIntlClientProvider>
      </QueryClientProvider>
    </PublicEnvProvider>,
  );
  unmount = view.unmount;
  await settle();
  return document.querySelector('[role="dialog"]')?.textContent ?? "";
};

test("every language reads the top-up prices in its format locale, the euro once", async () => {
  assert.equal(locales.length, 13);
  for (const locale of locales) {
    const text = await renderModal(locale);
    const formatLocale = resolveFormatLocale(locale).intl;
    const euros = (cents: number) => formatCurrency(cents / 100, "EUR", formatLocale);

    // Ultra's price per SMS, in the upsell, and each package's total.
    assert.ok(text.includes(euros(7)), `${locale}: ${text}`);
    for (const pkg of [50, 100, 250, 500]) {
      assert.ok(text.includes(euros(pkg * 12)), `${locale}: ${pkg} SMS`);
    }
    assert.ok(!text.includes("€€"), `${locale}: the euro twice`);
    assert.ok(!/\d€/.test(text), `${locale}: a hand-built "0,07€"`);
    unmount();
    unmount = () => {};
    document.body.innerHTML = "";
  }
});

test("the messages leave the currency symbol to the formatter", () => {
  for (const locale of locales) {
    const topup = catalog(locale).dashboard.sms.topup;
    for (const message of [topup.description, topup.upsell.ultraBenefit, topup.pay]) {
      assert.ok(!message.includes("€"), `${locale}: ${message}`);
    }
    assert.ok(topup.upsell.ultraBenefit.includes("{price}"), locale);
  }
});
