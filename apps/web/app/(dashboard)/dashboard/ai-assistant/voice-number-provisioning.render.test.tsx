import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import { mount } from "@/lib/testing/dom";
import messages from "@/messages/en.json";

// The store's country starts the number it links by hand, even when the
// number search does not cover that country and starts on another one.

mock.module("next/navigation", {
  namedExports: { useRouter: () => ({ refresh: () => {} }) },
});
mock.module("./voice-provisioning-actions", {
  namedExports: {
    linkVoiceNumber: async () => ({}),
    provisionVoiceNumber: async () => ({}),
    releaseVoiceNumber: async () => ({}),
    searchVoiceNumbers: async () => ({ numbers: [] }),
  },
});

let VoiceNumberProvisioning: typeof import("./voice-number-provisioning").VoiceNumberProvisioning;
before(async () => {
  ({ VoiceNumberProvisioning } = await import("./voice-number-provisioning"));
});

let unmount: (() => void) | null = null;
afterEach(() => {
  unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

test("a store in India links its own number starting on +91", () => {
  // No garbage collection timer: it would keep the test process alive.
  const queryClient = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  const view = mount(
    <QueryClientProvider client={queryClient}>
      <NextIntlClientProvider locale="en" messages={messages}>
        <VoiceNumberProvisioning
          boundNumber={null}
          isProvisioned={false}
          webhookUrl="https://app.louez.test/api/voice/incoming"
          defaultCountry="IN"
          disabled
        />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  unmount = view.unmount;

  const advanced = [...view.container.querySelectorAll("button")].find(
    (button) => button.textContent === messages.dashboard.settings.aiVoiceAgent.number.advanced,
  ) as unknown as HTMLButtonElement | undefined;
  assert.ok(advanced, "the manual link is offered");
  act(() => advanced.click());

  const manualNumber = view.container.querySelector(
    "#voice-manual-number",
  ) as unknown as HTMLInputElement;
  assert.equal(manualNumber.value, "+91");
});
