import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { NextIntlClientProvider } from "next-intl";

import { NativeAppProvider } from "@/components/native/native-app-provider";
import { BROWSER_CONTEXT, type NativeAppContext } from "@/lib/native/app-context";
import { mount } from "@/lib/testing/dom";
import messages from "@/messages/en.json";

// Styles the loader cannot read; their class names do not matter here.
for (const cssModule of [
  "@/components/dashboard/ai-mascot/ai-mascot.module.css",
  "@/app/(dashboard)/dashboard/ai-credits/perks/perks.module.css",
]) {
  mock.module(cssModule, { defaultExport: {} });
}

const IN_APP: NativeAppContext = {
  isNativeApp: true,
  platform: "ios",
  appVersion: "1.0.0",
  protocolVersion: 1,
};

const RENTAL = "250 AI credits / month";

let AiCreditsPerks: typeof import("./ai-credits-perks").AiCreditsPerks;

before(async () => {
  ({ AiCreditsPerks } = await import("./ai-credits-perks"));
});

let unmount: (() => void) | null = null;
afterEach(() => {
  unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

const render = (context: NativeAppContext): string => {
  const view = mount(
    <NativeAppProvider value={context}>
      <NextIntlClientProvider locale="en" messages={messages}>
        <AiCreditsPerks
          advisorEnabled={false}
          voiceEnabled={false}
          photoCredits={2}
          bgRemovalCredits={1}
          voiceCreditsPerMinute={10}
          numberRentalCredits={250}
          advisorPreview={{
            storeName: "Ar Mor",
            logoUrl: null,
            primaryColor: "#0f766e",
            welcomeMessage: null,
          }}
        />
      </NextIntlClientProvider>
    </NativeAppProvider>,
  );
  unmount = view.unmount;
  return view.container.textContent ?? "";
};

test("the voice tile shows the number's monthly price in a browser", () => {
  assert.ok(render(BROWSER_CONTEXT).includes(RENTAL));
});

test("the voice tile keeps the call price but not the number's in the app", () => {
  const text = render(IN_APP);
  assert.ok(text.includes("10 credits / call minute"), text);
  assert.ok(!text.includes(RENTAL), text);
});
