import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { afterEach, before, mock, test } from "node:test";
import { pathToFileURL } from "node:url";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import { NativeAppProvider } from "@/components/native/native-app-provider";
import { KeyboardShortcutsProvider } from "@/components/shared/keyboard-shortcuts-provider";
import { BROWSER_CONTEXT, type NativeAppContext } from "@/lib/native/app-context";
import { mount } from "@/lib/testing/dom";
import messages from "@/messages/en.json";
import { StoreProvider } from "@/contexts/store-context";

// The store's country starts the number it links by hand, even when the
// number search does not cover that country and starts on another one.
// Inside the Louez app no number is rented: only the form to link one.

mock.module("next/navigation", {
  namedExports: { useRouter: () => ({ refresh: () => {} }) },
});
// Analytics are not sent: posthog's React entry is a directory the loader resolves
// through CommonJS, so it is mocked at the file it resolves to.
mock.module(pathToFileURL(createRequire(import.meta.url).resolve("posthog-js/react")).href, {
  namedExports: { usePostHog: () => ({ capture: () => {} }) },
});
// The credits top-up reaches the auth server: out of this test.
mock.module("@/components/dashboard/ai-credits-topup-host", {
  namedExports: { openAiCreditsTopup: () => {} },
});
mock.module("@/lib/queries/ai.queries", {
  namedExports: {
    aiQueries: {
      voiceNumbers: (input: object) => ({
        queryKey: ["voice-numbers", input],
        queryFn: async () => {
          searches += 1;
          return { numbers: [] };
        },
      }),
    },
    aiMutations: { linkVoiceNumber: () => ({}), provisionVoiceNumber: () => ({}) },
  },
});

let searches = 0;
let VoiceNumberProvisioning: typeof import("./voice-number-provisioning").VoiceNumberProvisioning;
before(async () => {
  ({ VoiceNumberProvisioning } = await import("./voice-number-provisioning"));
});

let unmount: (() => void) | null = null;
afterEach(() => {
  unmount?.();
  unmount = null;
  searches = 0;
  document.body.innerHTML = "";
});

const IN_APP: NativeAppContext = {
  isNativeApp: true,
  platform: "ios",
  appVersion: "1.0.0",
  protocolVersion: 1,
};

const renderProvisioning = ({
  context = BROWSER_CONTEXT,
  defaultCountry = "FR",
  disabled = false,
  hasRentalFunds = true,
  role = "owner",
}: {
  context?: NativeAppContext;
  defaultCountry?: string;
  disabled?: boolean;
  hasRentalFunds?: boolean;
  role?: "owner" | "member";
}) => {
  // No garbage collection timer: it would keep the test process alive.
  const queryClient = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  const view = mount(
    <NativeAppProvider value={context}>
      <QueryClientProvider client={queryClient}>
        <NextIntlClientProvider locale="en" messages={messages}>
          <KeyboardShortcutsProvider initialShortcuts={{}}>
            <StoreProvider
              role={role}
              storeId="store"
              storeSlug="store"
              storeName="Store"
              currency="EUR"
            >
              <VoiceNumberProvisioning
                webhookUrl="https://app.louez.test/api/voice/incoming"
                defaultCountry={defaultCountry}
                disabled={disabled}
                numberRentalCredits={hasRentalFunds ? null : 300}
                voiceCreditsPerMinute={null}
                hasRentalFunds={hasRentalFunds}
              />
            </StoreProvider>
          </KeyboardShortcutsProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>
    </NativeAppProvider>,
  );
  unmount = view.unmount;
  return view;
};

const voiceTexts = messages.dashboard.settings.aiVoiceAgent;

test("a store in India links its own number starting on +91", () => {
  const view = renderProvisioning({ defaultCountry: "IN", disabled: true });

  // The radio of the "link my own number" choice card.
  const advanced = [...view.container.querySelectorAll("[data-slot=radio-card]")]
    .find((card) =>
      card.textContent?.includes(messages.dashboard.settings.aiVoiceAgent.number.advanced),
    )
    ?.querySelector("[role=radio]") as unknown as HTMLButtonElement | undefined;
  assert.ok(advanced, "the manual link is offered");
  act(() => advanced.click());

  const manualNumber = view.container.querySelector(
    "#voice-manual-number",
  ) as unknown as HTMLInputElement;
  assert.equal(manualNumber.value, "+91");
});

test("a browser offers to rent a number, and says when the balance is short", () => {
  const view = renderProvisioning({ hasRentalFunds: false });
  const text = view.container.textContent ?? "";
  assert.ok(text.includes(voiceTexts.number.costNote), "the rental is offered");
  assert.ok(text.includes(voiceTexts.setup.insufficientCta), "the recharge is offered");
  assert.equal(searches, 1, "the numbers to rent are searched");
});

test("a member who does not manage the settings is not offered a recharge", () => {
  const view = renderProvisioning({ hasRentalFunds: false, role: "member" });
  const text = view.container.textContent ?? "";
  assert.ok(text.includes(voiceTexts.setup.insufficientTitle), "the short balance is said");
  assert.ok(!text.includes(voiceTexts.setup.insufficientCta), "without a way to recharge");
});

test("the app only links a number the store owns: no rental, no recharge", () => {
  const view = renderProvisioning({ context: IN_APP, hasRentalFunds: false });
  const text = view.container.textContent ?? "";
  assert.ok(view.container.querySelector("#voice-manual-number"), "the link form is there");
  assert.equal(view.container.querySelectorAll("[data-slot=radio-card]").length, 0);
  for (const hidden of [
    voiceTexts.number.costNote,
    voiceTexts.setup.why,
    voiceTexts.setup.insufficientTitle,
    voiceTexts.setup.insufficientCta,
  ]) {
    assert.ok(!text.includes(hidden), hidden);
  }
  assert.ok(!/recharge|top up|buy/i.test(text), text);
  assert.equal(searches, 0, "no number to rent is searched");
});
