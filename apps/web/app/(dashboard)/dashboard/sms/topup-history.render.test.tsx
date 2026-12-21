import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, before, test } from "node:test";
import { NextIntlClientProvider } from "next-intl";

import { NativeAppProvider } from "@/components/native/native-app-provider";
import { BROWSER_CONTEXT, type NativeAppContext } from "@/lib/native/app-context";
import { mount } from "@/lib/testing/dom";
import messages from "@/messages/en.json";

import type { TopupTransaction } from "./actions";

const IN_APP: NativeAppContext = {
  isNativeApp: true,
  platform: "ios",
  appVersion: "1.0.0",
  protocolVersion: 1,
};

const TOPUP: TopupTransaction = {
  id: "topup_1",
  quantity: 100,
  unitPriceCents: 8,
  totalAmountCents: 800,
  currency: "eur",
  status: "completed",
  createdAt: new Date("2026-11-02T10:00:00Z"),
  completedAt: new Date("2026-11-02T10:01:00Z"),
};

let TopupHistorySheet: typeof import("./topup-history").TopupHistorySheet;

before(async () => {
  ({ TopupHistorySheet } = await import("./topup-history"));
});

let unmount: (() => void) | null = null;
afterEach(() => {
  unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

/** The drawer's text: it renders in a portal, outside the mounted node. */
const render = (context: NativeAppContext): string => {
  const view = mount(
    <NativeAppProvider value={context}>
      <NextIntlClientProvider locale="en" messages={messages} timeZone="Europe/Paris">
        <TopupHistorySheet open onOpenChange={() => {}} transactions={[TOPUP]} />
      </NextIntlClientProvider>
    </NativeAppProvider>,
  );
  unmount = view.unmount;
  return document.body.textContent ?? "";
};

test("a browser lists the top-ups with what they cost", () => {
  const text = render(BROWSER_CONTEXT);
  assert.ok(text.includes(messages.dashboard.sms.topupHistory.title), text);
  assert.ok(text.includes("€8.00"), text);
});

test("the app lists the credits received, with no price nor purchase wording", () => {
  const text = render(IN_APP);
  assert.ok(text.includes(messages.dashboard.sms.topupHistory.titleInApp), text);
  assert.ok(text.includes(messages.dashboard.sms.topupHistory.totalReceivedInApp), text);
  assert.doesNotMatch(text, /€|top-up|purchase|spent/i, text);
});
