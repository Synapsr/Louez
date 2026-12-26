import assert from "node:assert/strict";
import { test } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import type { PaymentInstructionsView } from "@/lib/reservations/util.payment-instructions";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

import { PaymentInstructionsCard } from "./payment-instructions-card";

// tsx loads the shared UI package through CommonJS with the classic JSX runtime.
Object.assign(globalThis, { React });

const instructions: PaymentInstructionsView = {
  text: "IBAN FR76 3000 4000\n<b>Or cash</b>",
  link: { url: "https://paypal.me/store", site: "paypal.me" },
  due: 70,
  currency: "GBP",
  onceAccepted: false,
};

const render = (view: Partial<PaymentInstructionsView> = {}) =>
  renderToStaticMarkup(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.test",
        NEXT_PUBLIC_APP_DOMAIN: "louez.test",
      })}
    >
      <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
        <PaymentInstructionsCard
          instructions={{ ...instructions, ...view }}
          reservationNumber="R-00094"
          storeName="Brest Surf"
        />
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  );

test("what is left, in the booking's currency, the store's words as text, and its page", () => {
  const html = render();
  assert.match(html, /How to pay £70\.00/);
  assert.match(html, /IBAN FR76 3000 4000\n&lt;b&gt;Or cash&lt;\/b&gt;/);
  assert.match(html, /Reference to give with your payment: <span[^>]*>R-00094<\/span>/);
  assert.match(html, /<a [^>]*href="https:\/\/paypal\.me\/store"/);
  assert.match(html, /rel="noopener noreferrer"/);
  assert.match(html, /Pay on paypal\.me/);
});

test("a request waiting for its answer: how it will be paid, and nothing to press", () => {
  const html = render({ onceAccepted: true });
  assert.match(html, /Nothing to pay yet: wait until Brest Surf accepts your request\./);
  assert.match(html, /Pay on paypal\.me/);
  assert.doesNotMatch(html, /<a /);
  assert.doesNotMatch(html, /Reference to give/);
});
